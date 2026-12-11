# Fase 6: Carrinho e pedidos (transações no DynamoDB)

O cliente monta o carrinho e fecha o pedido. O ponto central desta fase é o **checkout atômico**: baixar o estoque, criar o pedido e esvaziar o carrinho acontecem **juntos ou não acontecem**. Assim, dois clientes nunca compram a última unidade ao mesmo tempo.

---

## Passo A: Lambda do carrinho

### O que estamos usando e o motivo
Os itens do carrinho ficam na partição do usuário (`PK = USUARIO#<sub>`, `SK = CARRINHO#<produtoId>`). Por isso uma única `Query` com `begins_with` traz o carrinho inteiro (Fase 2, Passo A).

Guardamos nome e preço no item **só para exibir**. No checkout o preço é recalculado a partir do produto, porque o cliente pode ter adicionado o item há dias e o preço pode ter mudado.

`PUT /carrinho/{produtoId}` define a quantidade (e não "soma 1"). Assim, repetir a requisição dá o mesmo resultado (é **idempotente**), o que é importante quando a rede falha e o navegador tenta de novo.

### Código (`lambda/carrinho/index.ts`)
```typescript
import { GetCommand, PutCommand, QueryCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { db, nomeTabela } from '../compartilhado/dynamo';
import { chaves } from '../compartilhado/chaves';
import { rota, resposta, exigirGrupo, lerCorpo, ErroHttp, Evento } from '../compartilhado/http';

export const MAX_ITENS = 25; // limite de uma transação do DynamoDB: 100 operações (ver Passo B)

export const handler = rota(async (evento) => {
  const eu = exigirGrupo(evento, 'cliente');
  switch (evento.routeKey) {
    case 'GET /carrinho': return listar(eu.id);
    case 'PUT /carrinho/{produtoId}': return definir(eu.id, evento);
    case 'DELETE /carrinho/{produtoId}': return remover(eu.id, evento);
    default: throw new ErroHttp(404, 'Rota não encontrada');
  }
});

export async function itensDoCarrinho(usuarioId: string) {
  const r = await db.send(new QueryCommand({
    TableName: nomeTabela(),
    KeyConditionExpression: 'PK = :u AND begins_with(SK, :c)',
    ExpressionAttributeValues: { ':u': chaves.usuario(usuarioId), ':c': 'CARRINHO#' },
  }));
  return (r.Items ?? []).map((i) => ({
    produtoId: i.produtoId as string,
    nome: i.nome as string,
    precoCentavos: i.precoCentavos as number,
    quantidade: i.quantidade as number,
  }));
}

async function listar(usuarioId: string) {
  const itens = await itensDoCarrinho(usuarioId);
  const totalCentavos = itens.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0);
  return resposta(200, { itens, totalCentavos });
}

async function definir(usuarioId: string, evento: Evento) {
  const produtoId = evento.pathParameters!.produtoId!;
  const { quantidade } = lerCorpo(evento);
  if (!Number.isInteger(quantidade) || (quantidade as number) < 1 || (quantidade as number) > 10)
    throw new ErroHttp(400, 'quantidade deve ser um inteiro de 1 a 10');

  const p = await db.send(new GetCommand({ TableName: nomeTabela(), Key: chaves.produto(produtoId) }));
  if (!p.Item) throw new ErroHttp(404, 'Produto não encontrado');
  if ((quantidade as number) > p.Item.estoque) throw new ErroHttp(409, 'Estoque insuficiente');

  const atuais = await itensDoCarrinho(usuarioId);
  if (!atuais.some((i) => i.produtoId === produtoId) && atuais.length >= MAX_ITENS)
    throw new ErroHttp(409, `O carrinho aceita até ${MAX_ITENS} produtos diferentes`);

  await db.send(new PutCommand({
    TableName: nomeTabela(),
    Item: {
      ...chaves.itemCarrinho(usuarioId, produtoId),
      tipo: 'ITEM_CARRINHO',
      produtoId,
      nome: p.Item.nome,
      precoCentavos: p.Item.precoCentavos,
      quantidade,
    },
  }));
  return resposta(200, { produtoId, quantidade });
}

async function remover(usuarioId: string, evento: Evento) {
  const produtoId = evento.pathParameters!.produtoId!;
  await db.send(new DeleteCommand({ TableName: nomeTabela(), Key: chaves.itemCarrinho(usuarioId, produtoId) }));
  return resposta(204);
}
```

---

## Passo B: Checkout com `TransactWriteItems`

### O que estamos usando e o motivo
`TransactWriteItems` executa até **100 operações** como uma só: se uma condição falhar, **nenhuma** é aplicada. No checkout:

1. Para cada produto: `estoque = estoque - quantidade`, **com a condição** `estoque >= quantidade AND precoCentavos = <preço lido>`. Isso impede estoque negativo e preço trocado no meio da compra.
2. Grava o pedido com status `PENDENTE`.
3. Apaga cada item do carrinho.

Com N produtos, são 2N + 1 operações. Por isso limitamos o carrinho a 25 produtos (2×25 + 1 = 51, bem abaixo de 100).

Se a transação for cancelada, o DynamoDB lança `TransactionCanceledException`, que vira `409 Conflict`: "estoque insuficiente ou produto alterado, revise o carrinho".

> **Custo:** cada escrita numa transação consome o **dobro** de unidades de escrita. Com 5 WCU, um checkout de 25 itens pode sofrer *throttling* momentâneo. O SDK tenta de novo sozinho. Para estudo, tudo bem.

### Código (`lambda/pedidos/index.ts`)
```typescript
import {
  BatchGetCommand, GetCommand, QueryCommand, TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { db, nomeTabela } from '../compartilhado/dynamo';
import { chaves, novoIdPedido, semChaves } from '../compartilhado/chaves';
import { rota, resposta, exigirGrupo, ErroHttp, Evento } from '../compartilhado/http';
import { itensDoCarrinho } from '../carrinho/index';

export const handler = rota(async (evento) => {
  const eu = exigirGrupo(evento, 'cliente');
  switch (evento.routeKey) {
    case 'POST /pedidos': return checkout(eu.id);
    case 'GET /pedidos': return listar(eu.id);
    case 'GET /pedidos/{id}': return buscar(eu.id, evento);
    default: throw new ErroHttp(404, 'Rota não encontrada');
  }
});

async function checkout(usuarioId: string) {
  const carrinho = await itensDoCarrinho(usuarioId);
  if (carrinho.length === 0) throw new ErroHttp(400, 'Carrinho vazio');

  // Preço e estoque ATUAIS de cada produto
  const lidos = await db.send(new BatchGetCommand({
    RequestItems: { [nomeTabela()]: { Keys: carrinho.map((i) => chaves.produto(i.produtoId)) } },
  }));
  const produtos = new Map((lidos.Responses?.[nomeTabela()] ?? []).map((p) => [p.id as string, p]));

  const itens = carrinho.map((i) => {
    const p = produtos.get(i.produtoId);
    if (!p) throw new ErroHttp(409, `O produto "${i.nome}" não está mais disponível`);
    return { produtoId: i.produtoId, nome: p.nome as string, precoCentavos: p.precoCentavos as number, quantidade: i.quantidade };
  });
  const totalCentavos = itens.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0);

  const pedidoId = novoIdPedido();
  const pedido = {
    ...chaves.pedido(usuarioId, pedidoId),
    tipo: 'PEDIDO',
    id: pedidoId,
    usuarioId,
    itens,
    totalCentavos,
    status: 'PENDENTE',
    criadoEm: new Date().toISOString(),
  };

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        ...itens.map((i) => ({
          Update: {
            TableName: nomeTabela(),
            Key: chaves.produto(i.produtoId),
            UpdateExpression: 'SET estoque = estoque - :q',
            ConditionExpression: 'estoque >= :q AND precoCentavos = :p',
            ExpressionAttributeValues: { ':q': i.quantidade, ':p': i.precoCentavos },
          },
        })),
        {
          Put: {
            TableName: nomeTabela(),
            Item: pedido,
            ConditionExpression: 'attribute_not_exists(PK)',
          },
        },
        ...itens.map((i) => ({
          Delete: { TableName: nomeTabela(), Key: chaves.itemCarrinho(usuarioId, i.produtoId) },
        })),
      ],
    }));
  } catch (e) {
    if ((e as Error).name === 'TransactionCanceledException')
      throw new ErroHttp(409, 'Estoque insuficiente ou produto alterado. Revise o carrinho.');
    throw e;
  }

  // Fase 7: aqui enviaremos o pedido para a fila de pagamento

  return resposta(201, semChaves(pedido));
}

async function listar(usuarioId: string) {
  const r = await db.send(new QueryCommand({
    TableName: nomeTabela(),
    KeyConditionExpression: 'PK = :u AND begins_with(SK, :p)',
    ExpressionAttributeValues: { ':u': chaves.usuario(usuarioId), ':p': 'PEDIDO#' },
    ScanIndexForward: false, // mais novos primeiro (o id é ordenável pelo tempo)
  }));
  return resposta(200, { pedidos: (r.Items ?? []).map(semChaves) });
}

async function buscar(usuarioId: string, evento: Evento) {
  const r = await db.send(new GetCommand({
    TableName: nomeTabela(),
    Key: chaves.pedido(usuarioId, evento.pathParameters!.id!),
  }));
  if (!r.Item) throw new ErroHttp(404, 'Pedido não encontrado');
  return resposta(200, semChaves(r.Item));
}
```

> Repare que o pedido fica na partição **do usuário**. Um cliente nunca consegue ler o pedido de outro, porque o `usuarioId` da chave vem do token.

---

## Passo C: Rotas na stack

### Código (na stack principal)
```typescript
const carrinho = criarFuncao(this, 'Carrinho', 'carrinho/index.ts', ambiente);
banco.tabela.grantReadWriteData(carrinho);
api.adicionarRotas('CarrinhoIntegracao', carrinho, [
  { metodo: apigw.HttpMethod.GET, caminho: '/carrinho' },
  { metodo: apigw.HttpMethod.PUT, caminho: '/carrinho/{produtoId}' },
  { metodo: apigw.HttpMethod.DELETE, caminho: '/carrinho/{produtoId}' },
]);

const pedidos = criarFuncao(this, 'Pedidos', 'pedidos/index.ts', ambiente);
banco.tabela.grantReadWriteData(pedidos);
api.adicionarRotas('PedidosIntegracao', pedidos, [
  { metodo: apigw.HttpMethod.POST, caminho: '/pedidos' },
  { metodo: apigw.HttpMethod.GET, caminho: '/pedidos' },
  { metodo: apigw.HttpMethod.GET, caminho: '/pedidos/{id}' },
]);
```

---

## Passo D: Testes do checkout

### Código (`test/pedidos.test.ts`)
```typescript
import { mockClient } from 'aws-sdk-client-mock';
import {
  DynamoDBDocumentClient, QueryCommand, BatchGetCommand, TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { handler } from '../lambda/pedidos/index';
import { eventoHttp } from './ajuda/evento';

process.env.TABELA = 'tabela-teste';
const dbMock = mockClient(DynamoDBDocumentClient);

const cliente = { sub: 'c1', grupos: ['cliente'] };

beforeEach(() => {
  dbMock.reset();
  dbMock.on(QueryCommand).resolves({
    Items: [{ produtoId: 'p1', nome: 'Caneca', precoCentavos: 1000, quantidade: 2 }],
  });
  dbMock.on(BatchGetCommand).resolves({
    Responses: { 'tabela-teste': [{ id: 'p1', nome: 'Caneca', precoCentavos: 1200, estoque: 5 }] },
  });
});

test('checkout usa o preço atual e roda numa transação', async () => {
  dbMock.on(TransactWriteCommand).resolves({});
  const r = await handler(eventoHttp('POST /pedidos', cliente));
  expect(r.statusCode).toBe(201);
  expect(JSON.parse(r.body!).totalCentavos).toBe(2400); // 2 × 1200 (preço novo, não o do carrinho)

  const transacao = dbMock.commandCalls(TransactWriteCommand)[0].args[0].input.TransactItems!;
  expect(transacao).toHaveLength(3); // 1 update de estoque + 1 put do pedido + 1 delete do carrinho
  expect(transacao[0].Update!.ConditionExpression).toContain('estoque >= :q');
});

test('estoque insuficiente vira 409', async () => {
  dbMock.on(TransactWriteCommand).rejects(
    Object.assign(new Error('cancelada'), { name: 'TransactionCanceledException' }),
  );
  const r = await handler(eventoHttp('POST /pedidos', cliente));
  expect(r.statusCode).toBe(409);
});

test('carrinho vazio vira 400', async () => {
  dbMock.on(QueryCommand).resolves({ Items: [] });
  const r = await handler(eventoHttp('POST /pedidos', cliente));
  expect(r.statusCode).toBe(400);
});

test('vendedor não faz pedido', async () => {
  const r = await handler(eventoHttp('POST /pedidos', { sub: 'v1', grupos: ['vendedor'] }));
  expect(r.statusCode).toBe(403);
});
```

---

## Passo E: Telas de carrinho e pedidos

### Código (`frontend/src/telas/Carrinho.tsx`)
```tsx
import { useEffect, useState } from 'react';
import { chamar, formatarPreco } from '../api';

interface Item { produtoId: string; nome: string; precoCentavos: number; quantidade: number }

export default function Carrinho({ aoFinalizar }: { aoFinalizar: () => void }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [erro, setErro] = useState('');

  const carregar = () => chamar<{ itens: Item[]; totalCentavos: number }>('GET', '/carrinho')
    .then((r) => { setItens(r.itens); setTotal(r.totalCentavos); })
    .catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  async function finalizar() {
    setErro('');
    try { await chamar('POST', '/pedidos'); aoFinalizar(); }
    catch (e) { setErro((e as Error).message); }
  }

  return (
    <section>
      <h2>Carrinho</h2>
      <ul>
        {itens.map((i) => (
          <li key={i.produtoId}>
            {i.quantidade}× {i.nome} · {formatarPreco(i.precoCentavos * i.quantidade)}{' '}
            <button onClick={() => chamar('DELETE', `/carrinho/${i.produtoId}`).then(carregar)}>remover</button>
          </li>
        ))}
      </ul>
      <p><strong>Total: {formatarPreco(total)}</strong></p>
      <button disabled={itens.length === 0} onClick={finalizar}>Finalizar pedido</button>
      {erro && <p style={{ color: 'crimson' }}>{erro}</p>}
    </section>
  );
}
```

### Código (`frontend/src/telas/Pedidos.tsx`)
```tsx
import { useEffect, useState } from 'react';
import { chamar, formatarPreco } from '../api';

interface Pedido { id: string; status: string; totalCentavos: number; criadoEm: string }

export default function Pedidos() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);

  useEffect(() => {
    const carregar = () => chamar<{ pedidos: Pedido[] }>('GET', '/pedidos').then((r) => setPedidos(r.pedidos));
    carregar();
    const intervalo = setInterval(carregar, 5000); // o status muda sozinho na Fase 7
    return () => clearInterval(intervalo);
  }, []);

  return (
    <section>
      <h2>Meus pedidos</h2>
      <ul>
        {pedidos.map((p) => (
          <li key={p.id}>
            {new Date(p.criadoEm).toLocaleString('pt-BR')} · {formatarPreco(p.totalCentavos)} · <strong>{p.status}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
```

> O *polling* a cada 5 s custa 12 requisições/min com a tela aberta. Para estudo é aceitável. Um WebSocket (API Gateway WebSocket) seria a alternativa "de produção".

No `Catalogo.tsx`, um botão em cada card (só para clientes logados):
```tsx
<button onClick={() => chamar('PUT', `/carrinho/${p.id}`, { quantidade: 1 }).then(() => alert('Adicionado!'))}>
  Adicionar ao carrinho
</button>
```

No `App.tsx`, acrescente as telas `'carrinho'` e `'pedidos'` ao tipo `Tela`, os botões na `<nav>` (só se `sessao?.grupos.includes('cliente')`) e:
```tsx
{tela === 'carrinho' && <Carrinho aoFinalizar={() => setTela('pedidos')} />}
{tela === 'pedidos' && <Pedidos />}
```

### Código (`frontend/src/demo.ts`, acrescentar antes do `throw`)
```typescript
const carrinho = new Map<string, number>();     // declare no topo do arquivo
const pedidos: any[] = [];                       // declare no topo do arquivo

if (metodo === 'PUT' && caminho.startsWith('/carrinho/')) {
  carrinho.set(caminho.split('/')[2], corpo.quantidade);
  return {};
}
if (metodo === 'DELETE' && caminho.startsWith('/carrinho/')) {
  carrinho.delete(caminho.split('/')[2]);
  return undefined;
}
if (rota === 'GET /carrinho') {
  const itens = [...carrinho].map(([id, quantidade]) => {
    const p = produtos.find((x) => x.id === id)!;
    return { produtoId: id, nome: p.nome, precoCentavos: p.precoCentavos, quantidade };
  });
  return { itens, totalCentavos: itens.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0) };
}
if (rota === 'POST /pedidos') {
  const { itens, totalCentavos } = (await apiDemo('GET', '/carrinho', undefined, sessao)) as any;
  const pedido = { id: String(Date.now()), itens, totalCentavos, status: 'PENDENTE', criadoEm: new Date().toISOString() };
  pedidos.unshift(pedido);
  carrinho.clear();
  setTimeout(() => { pedido.status = 'PAGO'; }, 3000); // simula a Fase 7
  return pedido;
}
if (rota === 'GET /pedidos') return { pedidos };
```

---

## Passo F: Testar no ar 🔒 conta
Crie um produto com estoque 1 (como vendedor). Depois, com **duas contas de cliente** em duas janelas anônimas, coloque o produto no carrinho e finalize ao mesmo tempo. Um pedido é criado, e o outro recebe "Estoque insuficiente". Essa é a transação funcionando.
