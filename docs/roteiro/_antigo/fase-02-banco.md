# Fase 2: Banco de dados (DynamoDB single-table)

Nesta fase criamos a tabela que vai guardar produtos, carrinhos e pedidos. Ainda não existe API: modelamos os dados e deixamos prontos os utilitários que as Lambdas vão usar.

---

## Passo A: Modelagem e padrões de acesso

### O que estamos usando e o motivo
No DynamoDB você **não** começa pelas tabelas, e sim pelas **perguntas** que a aplicação vai fazer ao banco (padrões de acesso). No modelo **single-table**, todas as entidades vivem numa única tabela. A chave primária é genérica (`PK` + `SK`) e o tipo de cada item é definido pelo **prefixo** da chave. Itens que são lidos juntos ficam na mesma partição (mesmo `PK`). Assim uma única `Query` traz, por exemplo, o carrinho inteiro de um usuário.

Índices secundários globais (GSI) são "cópias reorganizadas" da tabela, com outra chave, para responder perguntas que a chave principal não responde.

| Pergunta (padrão de acesso) | Onde | Chave |
|---|---|---|
| Buscar um produto pelo id | tabela | `PK = PRODUTO#<id>`, `SK = METADADOS` |
| Listar o catálogo (mais novos primeiro) | GSI2 | `GSI2PK = CATALOGO`, ordenado por `GSI2SK = <criadoEm>` |
| Listar os produtos de um vendedor | GSI1 | `GSI1PK = VENDEDOR#<sub>`, `GSI1SK = PRODUTO#<criadoEm>` |
| Ver o carrinho de um usuário | tabela | `PK = USUARIO#<sub>`, `SK begins_with CARRINHO#` |
| Listar os pedidos de um usuário | tabela | `PK = USUARIO#<sub>`, `SK begins_with PEDIDO#` |
| Buscar um pedido | tabela | `PK = USUARIO#<sub>`, `SK = PEDIDO#<pedidoId>` |

`<sub>` é o id único do usuário no Cognito, que vem dentro do token JWT.

Exemplo de como os itens ficam na tabela:

| PK | SK | GSI1PK | GSI1SK | GSI2PK | GSI2SK | outros atributos |
|---|---|---|---|---|---|---|
| `PRODUTO#a1` | `METADADOS` | `VENDEDOR#v9` | `PRODUTO#2026-11-26T…` | `CATALOGO` | `2026-11-26T…#a1` | nome, precoCentavos, estoque… |
| `USUARIO#c3` | `CARRINHO#a1` | | | | | quantidade |
| `USUARIO#c3` | `PEDIDO#1764…-9f2c` | | | | | status, itens, totalCentavos |

> **Dinheiro sempre em centavos (inteiro).** `0.1 + 0.2 !== 0.3` em JavaScript, então R$ 19,90 vira `1990`.

> `GSI2PK = CATALOGO` coloca todo o catálogo numa partição só. Para um projeto de estudo não tem problema. Com milhões de produtos, você distribuiria por categoria.

---

## Passo B: Construct da tabela

### O que estamos usando e o motivo
O modo **PROVISIONED** com capacidade fixa e baixa é o que o "always free" do DynamoDB cobre: 25 unidades de leitura e 25 de escrita **somando tabela e índices**, além de 25 GB. Usamos 5/5 na tabela e em cada GSI = 15/15. Não usamos auto scaling, porque ele cria alarmes no CloudWatch, e só 10 alarmes são grátis.

Se o limite for estourado, o DynamoDB devolve erro de *throttling*, mas não cobra nada a mais. Para estudo, é exatamente o comportamento que queremos.

### Código (`lib/constructs/banco.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

const CAPACIDADE = { readCapacity: 5, writeCapacity: 5 };

export class Banco extends Construct {
  public readonly tabela: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.tabela = new dynamodb.Table(this, 'Tabela', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PROVISIONED,
      ...CAPACIDADE,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // didático: apaga junto com a stack
    });

    // Produtos por vendedor
    this.tabela.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
      ...CAPACIDADE,
    });

    // Catálogo público
    this.tabela.addGlobalSecondaryIndex({
      indexName: 'GSI2',
      partitionKey: { name: 'GSI2PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI2SK', type: dynamodb.AttributeType.STRING },
      ...CAPACIDADE,
    });
  }
}
```

### Código (na stack principal)
```typescript
import { Banco } from './constructs/banco';

const banco = new Banco(this, 'Banco');
new cdk.CfnOutput(this, 'TabelaNome', { value: banco.tabela.tableName });
```

---

## Passo C: Utilitários compartilhados das Lambdas

### O que estamos usando e o motivo
O **DocumentClient** (`@aws-sdk/lib-dynamodb`) converte objetos JavaScript para o formato do DynamoDB e de volta, então você escreve `{ nome: 'Caneca' }` em vez de `{ nome: { S: 'Caneca' } }`. Centralizamos as chaves num arquivo só, para que nenhuma Lambda "invente" um prefixo diferente.

O nome da tabela chega por variável de ambiente (`TABELA`), definida pelo CDK. Lemos essa variável **dentro de uma função**, não no carregamento do módulo, para os testes conseguirem definir o valor antes.

### Comandos
```bash
npm install --save-dev @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb
```

### Código (`lambda/compartilhado/dynamo.ts`)
```typescript
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

// DYNAMO_ENDPOINT só existe quando testamos com o DynamoDB Local (Passo E)
const cliente = new DynamoDBClient(
  process.env.DYNAMO_ENDPOINT ? { endpoint: process.env.DYNAMO_ENDPOINT } : {},
);

export const db = DynamoDBDocumentClient.from(cliente, {
  marshallOptions: { removeUndefinedValues: true },
});

export function nomeTabela(): string {
  const nome = process.env.TABELA;
  if (!nome) throw new Error('Variável de ambiente TABELA não definida');
  return nome;
}
```

### Código (`lambda/compartilhado/chaves.ts`)
```typescript
import { randomUUID } from 'node:crypto';

export const chaves = {
  produto: (id: string) => ({ PK: `PRODUTO#${id}`, SK: 'METADADOS' }),
  itemCarrinho: (usuarioId: string, produtoId: string) => ({
    PK: `USUARIO#${usuarioId}`,
    SK: `CARRINHO#${produtoId}`,
  }),
  pedido: (usuarioId: string, pedidoId: string) => ({
    PK: `USUARIO#${usuarioId}`,
    SK: `PEDIDO#${pedidoId}`,
  }),
  usuario: (usuarioId: string) => `USUARIO#${usuarioId}`,
  vendedor: (vendedorId: string) => `VENDEDOR#${vendedorId}`,
};

/** Id ordenável pelo tempo: os pedidos mais novos ficam no fim da partição. */
export function novoIdPedido(): string {
  return `${Date.now()}-${randomUUID().slice(0, 8)}`;
}

/** Remove os campos internos (PK, SK, GSI…) antes de devolver para o frontend. */
export function semChaves<T extends Record<string, unknown>>(item: T) {
  const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, ...resto } = item;
  return resto;
}
```

---

## Passo D: Testes da tabela (e da regra de custo)

### O que estamos usando e o motivo
Além de testar a estrutura, transformamos a **regra de custo** num teste: se alguém aumentar a capacidade acima do free tier, o `npm test` falha antes do deploy.

### Código (`test/banco.test.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Template } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';
import { chaves, novoIdPedido, semChaves } from '../lambda/compartilhado/chaves';

const template = Template.fromStack(new ServerlessMarketplaceStack(new cdk.App(), 'Teste'));

test('capacidade total dentro do always free (25 RCU / 25 WCU)', () => {
  const tabelas = Object.values(template.findResources('AWS::DynamoDB::Table')) as any[];
  let leitura = 0;
  let escrita = 0;
  for (const t of tabelas) {
    const p = t.Properties;
    leitura += p.ProvisionedThroughput.ReadCapacityUnits;
    escrita += p.ProvisionedThroughput.WriteCapacityUnits;
    for (const gsi of p.GlobalSecondaryIndexes ?? []) {
      leitura += gsi.ProvisionedThroughput.ReadCapacityUnits;
      escrita += gsi.ProvisionedThroughput.WriteCapacityUnits;
    }
  }
  expect(leitura).toBeLessThanOrEqual(25);
  expect(escrita).toBeLessThanOrEqual(25);
});

test('chaves seguem os prefixos do modelo', () => {
  expect(chaves.produto('a1')).toEqual({ PK: 'PRODUTO#a1', SK: 'METADADOS' });
  expect(chaves.itemCarrinho('u1', 'a1').SK).toBe('CARRINHO#a1');
});

test('ids de pedido são ordenáveis pelo tempo', () => {
  const a = novoIdPedido();
  const b = `${Date.now() + 1000}-00000000`;
  expect(a < b).toBe(true);
});

test('semChaves remove campos internos', () => {
  expect(semChaves({ PK: 'x', SK: 'y', GSI1PK: 'z', nome: 'Caneca' })).toEqual({ nome: 'Caneca' });
});
```

---

## Passo E (opcional): DynamoDB Local, sem conta

### O que estamos usando e o motivo
O **DynamoDB Local** é uma versão oficial e gratuita do DynamoDB que roda na sua máquina via Docker. Ele serve para experimentar as consultas do Passo A sem conta AWS. Ele aceita qualquer credencial, mas a CLI exige que exista alguma.

### Comandos
```bash
docker run -d --name dynamo-local -p 8000:8000 amazon/dynamodb-local
```
```bash
export AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_REGION=us-east-1
```
```bash
aws dynamodb create-table --endpoint-url http://localhost:8000 \
  --table-name marketplace-local \
  --attribute-definitions AttributeName=PK,AttributeType=S AttributeName=SK,AttributeType=S \
  --key-schema AttributeName=PK,KeyType=HASH AttributeName=SK,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST
```
```bash
aws dynamodb put-item --endpoint-url http://localhost:8000 --table-name marketplace-local \
  --item '{"PK":{"S":"USUARIO#c3"},"SK":{"S":"CARRINHO#a1"},"quantidade":{"N":"2"}}'
```
```bash
aws dynamodb query --endpoint-url http://localhost:8000 --table-name marketplace-local \
  --key-condition-expression "PK = :pk AND begins_with(SK, :sk)" \
  --expression-attribute-values '{":pk":{"S":"USUARIO#c3"},":sk":{"S":"CARRINHO#"}}'
```

Para rodar uma Lambda contra o banco local, defina `DYNAMO_ENDPOINT=http://localhost:8000` e `TABELA=marketplace-local`.

---

## Passo F: Deploy 🔒 conta
```bash
npm test && npx cdk deploy
```
No console do DynamoDB, a tabela deve aparecer com **Capacity mode: Provisioned** e 5/5 em cada índice.
