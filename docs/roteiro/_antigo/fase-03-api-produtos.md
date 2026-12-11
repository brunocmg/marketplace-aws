# Fase 3: API de produtos (API Gateway HTTP API + Lambda + JWT)

Nesta fase o marketplace ganha uma API: qualquer pessoa vê o catálogo, e só vendedores criam, editam e removem os **próprios** produtos. A autorização usa o token JWT do Cognito e os grupos da Fase 1.

---

## Passo A: Fábrica de Lambdas com padrões de custo

### O que estamos usando e o motivo
Vamos criar várias Lambdas, e todas precisam das mesmas configurações: runtime, log com retenção curta, código minificado. Uma função "fábrica" evita repetir isso e garante que nenhuma Lambda esqueça a retenção de log.

Usamos **ARM64 (Graviton)**: é ~20% mais barata por segundo, e o free tier (1 milhão de requisições + 400.000 GB-s por mês, *always free*) vale do mesmo jeito.

### Código (`lib/constructs/funcao.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import { NodejsFunction, NodejsFunctionProps } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';
import * as path from 'path';

export function criarFuncao(
  scope: Construct,
  id: string,
  entrada: string, // caminho dentro de /lambda, ex.: 'produtos/index.ts'
  ambiente: Record<string, string> = {},
  extras: Partial<NodejsFunctionProps> = {},
): NodejsFunction {
  return new NodejsFunction(scope, id, {
    entry: path.join(__dirname, '../../lambda', entrada),
    runtime: lambda.Runtime.NODEJS_22_X,
    architecture: lambda.Architecture.ARM_64,
    memorySize: 256,
    timeout: cdk.Duration.seconds(10),
    environment: ambiente,
    bundling: { minify: true },
    logGroup: new logs.LogGroup(scope, `${id}Logs`, {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    }),
    ...extras,
  });
}
```

> Se quiser, troque o `new NodejsFunction(...)` da Fase 1 por `criarFuncao(this, 'PosConfirmacao', 'pos-confirmacao/index.ts')`.

---

## Passo B: Construct da API com autorizador JWT

### O que estamos usando e o motivo
- **HTTP API** (API Gateway v2) é a versão mais simples e ~70% mais barata que a REST API. Ela tem autorizador JWT nativo.
- **`HttpUserPoolAuthorizer`**: o próprio API Gateway valida a assinatura, a expiração e o App Client do token do Cognito **antes** de chamar a Lambda. Requisição sem token válido recebe `401` e nem chega à Lambda (não gasta invocação).
- **Throttling** de 10 requisições/s: limita o estrago (e o custo) se alguém martelar a API.
- **CORS**: o navegador só deixa o site chamar a API se ela responder com os cabeçalhos certos. `*` é seguro aqui porque usamos o cabeçalho `Authorization`, não cookies. Na Fase 4 você pode restringir ao domínio do CloudFront.

### Código (`lib/constructs/api.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export interface ApiProps {
  userPool: cognito.IUserPool;
  userPoolClient: cognito.IUserPoolClient;
}

export interface Rota {
  metodo: apigw.HttpMethod;
  caminho: string;
  publica?: boolean; // sem token
}

export class Api extends Construct {
  public readonly httpApi: apigw.HttpApi;
  private readonly autorizador: HttpUserPoolAuthorizer;

  constructor(scope: Construct, id: string, props: ApiProps) {
    super(scope, id);

    this.httpApi = new apigw.HttpApi(this, 'HttpApi', {
      apiName: 'marketplace-api',
      createDefaultStage: false, // criamos o estágio abaixo, com throttling
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [
          apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST,
          apigw.CorsHttpMethod.PUT, apigw.CorsHttpMethod.DELETE,
        ],
        allowHeaders: ['authorization', 'content-type'],
        maxAge: cdk.Duration.hours(1),
      },
    });

    new apigw.HttpStage(this, 'Estagio', {
      httpApi: this.httpApi,
      autoDeploy: true,
      throttle: { rateLimit: 10, burstLimit: 20 },
    });

    this.autorizador = new HttpUserPoolAuthorizer('Cognito', props.userPool, {
      userPoolClients: [props.userPoolClient],
    });
  }

  /** Liga uma Lambda a várias rotas. */
  adicionarRotas(id: string, funcao: lambda.IFunction, rotas: Rota[]) {
    const integracao = new HttpLambdaIntegration(id, funcao);
    for (const rota of rotas) {
      this.httpApi.addRoutes({
        path: rota.caminho,
        methods: [rota.metodo],
        integration: integracao,
        authorizer: rota.publica ? undefined : this.autorizador,
      });
    }
  }
}
```

---

## Passo C: Utilitários HTTP das Lambdas

### O que estamos usando e o motivo
Quando a rota tem autorizador JWT, o API Gateway entrega as *claims* do token em `event.requestContext.authorizer.jwt.claims`. Daí tiramos o `sub` (id do usuário) e o `cognito:groups`.

**Pegadinha:** a HTTP API transforma listas em texto, então `["vendedor"]` chega como `"[vendedor]"`. A função `lerGrupos` cobre os dois formatos.

Também criamos um `ErroHttp` e um `rota(...)`: qualquer erro lançado vira uma resposta HTTP certa, e erro inesperado vira `500` sem vazar detalhes para o cliente.

### Comandos
```bash
npm install --save-dev @types/aws-lambda
```

### Código (`lambda/compartilhado/http.ts`)
```typescript
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';

export type Evento = APIGatewayProxyEventV2 | APIGatewayProxyEventV2WithJWTAuthorizer;
export type Resposta = APIGatewayProxyStructuredResultV2;

export class ErroHttp extends Error {
  constructor(public readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

export function resposta(status: number, corpo?: unknown): Resposta {
  return {
    statusCode: status,
    headers: { 'content-type': 'application/json' },
    body: corpo === undefined ? '' : JSON.stringify(corpo),
  };
}

export function lerGrupos(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.map(String);
  if (typeof valor !== 'string') return [];
  return valor.replace(/^\[|\]$/g, '').split(/[\s,]+/).filter(Boolean);
}

export function usuario(evento: Evento) {
  const claims = (evento as APIGatewayProxyEventV2WithJWTAuthorizer).requestContext.authorizer?.jwt?.claims;
  if (!claims?.sub) throw new ErroHttp(401, 'Não autenticado');
  return { id: String(claims.sub), grupos: lerGrupos(claims['cognito:groups']) };
}

export function exigirGrupo(evento: Evento, grupo: 'cliente' | 'vendedor') {
  const eu = usuario(evento);
  if (!eu.grupos.includes(grupo)) throw new ErroHttp(403, `Apenas ${grupo}s podem fazer isso`);
  return eu;
}

export function lerCorpo(evento: Evento): Record<string, unknown> {
  if (!evento.body) throw new ErroHttp(400, 'Corpo vazio');
  const texto = evento.isBase64Encoded ? Buffer.from(evento.body, 'base64').toString() : evento.body;
  try {
    const corpo = JSON.parse(texto);
    if (typeof corpo !== 'object' || corpo === null) throw new Error();
    return corpo;
  } catch {
    throw new ErroHttp(400, 'JSON inválido');
  }
}

export function rota(fn: (evento: Evento) => Promise<Resposta>) {
  return async (evento: Evento): Promise<Resposta> => {
    try {
      return await fn(evento);
    } catch (erro) {
      if (erro instanceof ErroHttp) return resposta(erro.status, { erro: erro.message });
      console.error(erro);
      return resposta(500, { erro: 'Erro interno' });
    }
  };
}
```

---

## Passo D: Lambda de produtos

### O que estamos usando e o motivo
Uma Lambda por **domínio** (produtos, carrinho, pedidos) que escolhe o que fazer pelo `routeKey` (ex.: `"POST /produtos"`). É um meio-termo entre "uma Lambda por rota", que gera muito código repetido, e "uma Lambda para tudo", que tem permissões demais.

Pontos de segurança:
- **Validação** de tudo que vem do cliente: nunca confie no corpo da requisição.
- **Dono do produto:** o `vendedorId` vem do **token**, nunca do corpo. Na edição e na remoção usamos `ConditionExpression`: o próprio DynamoDB recusa a operação se o produto não for seu. Isso é atômico, sem a brecha de "ler e depois escrever".

### Código (`lambda/produtos/validacao.ts`)
```typescript
import { ErroHttp } from '../compartilhado/http';

export interface DadosProduto {
  nome: string;
  descricao: string;
  precoCentavos: number;
  estoque: number;
}

export function validarProduto(corpo: Record<string, unknown>): DadosProduto {
  const { nome, descricao = '', precoCentavos, estoque } = corpo;
  if (typeof nome !== 'string' || nome.trim().length < 2 || nome.length > 100)
    throw new ErroHttp(400, 'nome deve ter de 2 a 100 caracteres');
  if (typeof descricao !== 'string' || descricao.length > 1000)
    throw new ErroHttp(400, 'descricao deve ter até 1000 caracteres');
  if (!Number.isInteger(precoCentavos) || (precoCentavos as number) <= 0)
    throw new ErroHttp(400, 'precoCentavos deve ser um inteiro positivo');
  if (!Number.isInteger(estoque) || (estoque as number) < 0)
    throw new ErroHttp(400, 'estoque deve ser um inteiro >= 0');
  return { nome: nome.trim(), descricao, precoCentavos: precoCentavos as number, estoque: estoque as number };
}
```

### Código (`lambda/produtos/index.ts`)
```typescript
import { randomUUID } from 'node:crypto';
import {
  GetCommand, PutCommand, QueryCommand, UpdateCommand, DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { db, nomeTabela } from '../compartilhado/dynamo';
import { chaves, semChaves } from '../compartilhado/chaves';
import { rota, resposta, exigirGrupo, lerCorpo, ErroHttp, Evento } from '../compartilhado/http';
import { validarProduto } from './validacao';

export const handler = rota(async (evento) => {
  switch (evento.routeKey) {
    case 'GET /produtos': return listarCatalogo(evento);
    case 'GET /produtos/{id}': return buscar(evento);
    case 'GET /meus-produtos': return listarMeus(evento);
    case 'POST /produtos': return criar(evento);
    case 'PUT /produtos/{id}': return atualizar(evento);
    case 'DELETE /produtos/{id}': return remover(evento);
    default: throw new ErroHttp(404, 'Rota não encontrada');
  }
});

async function listarCatalogo(evento: Evento) {
  const cursor = evento.queryStringParameters?.cursor;
  const r = await db.send(new QueryCommand({
    TableName: nomeTabela(),
    IndexName: 'GSI2',
    KeyConditionExpression: 'GSI2PK = :c',
    ExpressionAttributeValues: { ':c': 'CATALOGO' },
    ScanIndexForward: false, // mais novos primeiro
    Limit: 20,
    ExclusiveStartKey: cursor ? JSON.parse(Buffer.from(cursor, 'base64url').toString()) : undefined,
  }));
  return resposta(200, {
    produtos: (r.Items ?? []).map(semChaves),
    proximo: r.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(r.LastEvaluatedKey)).toString('base64url')
      : null,
  });
}

async function buscar(evento: Evento) {
  const id = evento.pathParameters!.id!;
  const r = await db.send(new GetCommand({ TableName: nomeTabela(), Key: chaves.produto(id) }));
  if (!r.Item) throw new ErroHttp(404, 'Produto não encontrado');
  return resposta(200, semChaves(r.Item));
}

async function listarMeus(evento: Evento) {
  const eu = exigirGrupo(evento, 'vendedor');
  const r = await db.send(new QueryCommand({
    TableName: nomeTabela(),
    IndexName: 'GSI1',
    KeyConditionExpression: 'GSI1PK = :v',
    ExpressionAttributeValues: { ':v': chaves.vendedor(eu.id) },
    ScanIndexForward: false,
  }));
  return resposta(200, { produtos: (r.Items ?? []).map(semChaves) });
}

async function criar(evento: Evento) {
  const eu = exigirGrupo(evento, 'vendedor');
  const dados = validarProduto(lerCorpo(evento));
  const id = randomUUID();
  const criadoEm = new Date().toISOString();
  const item = {
    ...chaves.produto(id),
    GSI1PK: chaves.vendedor(eu.id),
    GSI1SK: `PRODUTO#${criadoEm}`,
    GSI2PK: 'CATALOGO',
    GSI2SK: `${criadoEm}#${id}`,
    tipo: 'PRODUTO',
    id, vendedorId: eu.id, criadoEm,
    ...dados,
  };
  await db.send(new PutCommand({ TableName: nomeTabela(), Item: item }));
  return resposta(201, semChaves(item));
}

async function atualizar(evento: Evento) {
  const eu = exigirGrupo(evento, 'vendedor');
  const id = evento.pathParameters!.id!;
  const dados = validarProduto(lerCorpo(evento));
  try {
    const r = await db.send(new UpdateCommand({
      TableName: nomeTabela(),
      Key: chaves.produto(id),
      UpdateExpression: 'SET nome = :n, descricao = :d, precoCentavos = :p, estoque = :e',
      ConditionExpression: 'vendedorId = :eu', // só o dono altera (e o item precisa existir)
      ExpressionAttributeValues: {
        ':n': dados.nome, ':d': dados.descricao, ':p': dados.precoCentavos,
        ':e': dados.estoque, ':eu': eu.id,
      },
      ReturnValues: 'ALL_NEW',
    }));
    return resposta(200, semChaves(r.Attributes!));
  } catch (e) {
    if ((e as Error).name === 'ConditionalCheckFailedException')
      throw new ErroHttp(404, 'Produto não encontrado');
    throw e;
  }
}

async function remover(evento: Evento) {
  const eu = exigirGrupo(evento, 'vendedor');
  const id = evento.pathParameters!.id!;
  try {
    await db.send(new DeleteCommand({
      TableName: nomeTabela(),
      Key: chaves.produto(id),
      ConditionExpression: 'vendedorId = :eu',
      ExpressionAttributeValues: { ':eu': eu.id },
    }));
    return resposta(204);
  } catch (e) {
    if ((e as Error).name === 'ConditionalCheckFailedException')
      throw new ErroHttp(404, 'Produto não encontrado');
    throw e;
  }
}
```

> Devolvemos `404` (e não `403`) quando o produto é de outro vendedor. Assim ninguém descobre quais ids existem.

---

## Passo E: Ligar tudo na stack

### O que estamos usando e o motivo
`grantReadWriteData` cria a política IAM mínima para a Lambda ler e escrever **só nesta tabela** e nos índices dela (Princípio do Menor Privilégio, como no Passo G da Fase 1).

### Código (na stack principal, depois de `autenticacao` e `banco`)
```typescript
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { Api } from './constructs/api';
import { criarFuncao } from './constructs/funcao';

const api = new Api(this, 'Api', {
  userPool: autenticacao.userPool,
  userPoolClient: autenticacao.userPoolClient,
});

const ambiente = { TABELA: banco.tabela.tableName };

const produtos = criarFuncao(this, 'Produtos', 'produtos/index.ts', ambiente);
banco.tabela.grantReadWriteData(produtos);

api.adicionarRotas('ProdutosIntegracao', produtos, [
  { metodo: apigw.HttpMethod.GET, caminho: '/produtos', publica: true },
  { metodo: apigw.HttpMethod.GET, caminho: '/produtos/{id}', publica: true },
  { metodo: apigw.HttpMethod.GET, caminho: '/meus-produtos' },
  { metodo: apigw.HttpMethod.POST, caminho: '/produtos' },
  { metodo: apigw.HttpMethod.PUT, caminho: '/produtos/{id}' },
  { metodo: apigw.HttpMethod.DELETE, caminho: '/produtos/{id}' },
]);

new cdk.CfnOutput(this, 'ApiUrl', { value: api.httpApi.apiEndpoint });
```

---

## Passo F: Testes da Lambda de produtos

### O que estamos usando e o motivo
Montamos eventos falsos do API Gateway (com as claims do JWT) e simulamos o DynamoDB com `aws-sdk-client-mock`. Testamos as regras de negócio que mais importam: cliente não cria produto, dados inválidos dão `400`, e o vendedor vem do token.

### Código (`test/ajuda/evento.ts`)
```typescript
export function eventoHttp(
  routeKey: string,
  opcoes: { corpo?: unknown; params?: Record<string, string>; sub?: string; grupos?: string[] } = {},
): any {
  return {
    routeKey,
    body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
    isBase64Encoded: false,
    pathParameters: opcoes.params,
    queryStringParameters: undefined,
    requestContext: opcoes.sub
      ? {
          authorizer: {
            jwt: {
              claims: { sub: opcoes.sub, 'cognito:groups': `[${(opcoes.grupos ?? []).join(' ')}]` },
            },
          },
        }
      : {},
  };
}
```

### Código (`test/produtos.test.ts`)
```typescript
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { handler } from '../lambda/produtos/index';
import { lerGrupos } from '../lambda/compartilhado/http';
import { eventoHttp } from './ajuda/evento';

process.env.TABELA = 'tabela-teste';
const dbMock = mockClient(DynamoDBDocumentClient);
beforeEach(() => dbMock.reset());

const produtoValido = { nome: 'Caneca', descricao: 'Azul', precoCentavos: 2990, estoque: 3 };

test('lerGrupos entende o formato da HTTP API', () => {
  expect(lerGrupos('[vendedor cliente]')).toEqual(['vendedor', 'cliente']);
  expect(lerGrupos(['vendedor'])).toEqual(['vendedor']);
  expect(lerGrupos(undefined)).toEqual([]);
});

test('cliente não pode criar produto', async () => {
  const r = await handler(eventoHttp('POST /produtos', { corpo: produtoValido, sub: 'c1', grupos: ['cliente'] }));
  expect(r.statusCode).toBe(403);
  expect(dbMock.commandCalls(PutCommand)).toHaveLength(0);
});

test('preço inválido dá 400', async () => {
  const r = await handler(eventoHttp('POST /produtos', {
    corpo: { ...produtoValido, precoCentavos: 29.9 }, sub: 'v1', grupos: ['vendedor'],
  }));
  expect(r.statusCode).toBe(400);
});

test('vendedor cria produto e o dono vem do token', async () => {
  dbMock.on(PutCommand).resolves({});
  const r = await handler(eventoHttp('POST /produtos', {
    corpo: { ...produtoValido, vendedorId: 'outra-pessoa' }, sub: 'v1', grupos: ['vendedor'],
  }));
  expect(r.statusCode).toBe(201);
  const item = dbMock.commandCalls(PutCommand)[0].args[0].input.Item!;
  expect(item.vendedorId).toBe('v1');
  expect(item.GSI1PK).toBe('VENDEDOR#v1');
  expect(item.GSI2PK).toBe('CATALOGO');
});

test('editar produto de outro vendedor dá 404', async () => {
  const erro = Object.assign(new Error('falhou'), { name: 'ConditionalCheckFailedException' });
  dbMock.on(UpdateCommand).rejects(erro);
  const r = await handler(eventoHttp('PUT /produtos/{id}', {
    corpo: produtoValido, params: { id: 'p1' }, sub: 'v2', grupos: ['vendedor'],
  }));
  expect(r.statusCode).toBe(404);
});
```

---

## Passo G: Testar no ar 🔒 conta
```bash
npx cdk deploy
```
```bash
curl -s "$API_URL/produtos"
```
```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API_URL/produtos" -d '{}'
```
O primeiro comando deve devolver `{"produtos":[],"proximo":null}`. O segundo deve imprimir `401` (sem token, barrado pelo API Gateway).

As rotas autenticadas ficam mais fáceis de testar pelo frontend (Fase 4), que faz o login SRP para você.

> **Custo:** a HTTP API custa US$ 1,00 por milhão de requisições e não está no *always free*. Mil requisições de teste custam US$ 0,001, coberto pelos créditos da conta nova.
