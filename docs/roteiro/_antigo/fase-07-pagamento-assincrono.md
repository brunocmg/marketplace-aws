# Fase 7: Pagamento assíncrono (SQS + DLQ + SNS)

O checkout não espera o "pagamento": ele cria o pedido `PENDENTE`, coloca uma mensagem numa **fila** e responde na hora. Outra Lambda consome a fila, simula o pagamento, atualiza o pedido para `PAGO` ou `RECUSADO` e dispara um **e-mail** pelo SNS.

O pagamento é **simulado**: nenhum gateway real, nenhum custo, nenhum dado de cartão.

---

## Passo A: Fila, fila de mensagens mortas e tópico

### O que estamos usando e o motivo
- **SQS (fila):** desacopla o checkout do pagamento. Se o processador cair, as mensagens esperam na fila e nada se perde. O *always free* cobre 1 milhão de requisições/mês.
- **DLQ (Dead-Letter Queue):** se uma mensagem falhar 3 vezes, ela vai para uma fila separada em vez de ficar em loop para sempre. Na Fase 8 criamos um alarme para "DLQ com mensagem".
- **Visibility timeout de 60 s:** enquanto a Lambda processa, a mensagem fica invisível para outros consumidores. A regra prática é pelo menos 6× o timeout da Lambda (10 s).
- **SNS (tópico):** publica a notificação, e quem assinou recebe. A assinatura de e-mail é grátis até 1.000 e-mails/mês.

### Código (`lib/constructs/pedidos.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

export interface PedidosProps {
  emailNotificacao?: string;
}

export class Pedidos extends Construct {
  public readonly fila: sqs.Queue;
  public readonly dlq: sqs.Queue;
  public readonly topico: sns.Topic;

  constructor(scope: Construct, id: string, props: PedidosProps = {}) {
    super(scope, id);

    this.dlq = new sqs.Queue(this, 'PagamentosDlq', {
      retentionPeriod: cdk.Duration.days(14), // tempo para investigar
    });

    this.fila = new sqs.Queue(this, 'Pagamentos', {
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: { queue: this.dlq, maxReceiveCount: 3 },
    });

    this.topico = new sns.Topic(this, 'Notificacoes', { displayName: 'Marketplace' });

    if (props.emailNotificacao) {
      this.topico.addSubscription(new subs.EmailSubscription(props.emailNotificacao));
    }
  }
}
```

> **Sobre o e-mail:** uma assinatura de e-mail do SNS manda **todas** as notificações para um endereço, e o dono do endereço precisa clicar em "Confirm subscription". Para o estudo, use o seu e-mail: você recebe os avisos de todos os pedidos. O desafio extra no fim desta fase mostra como mandar só para o comprador.

---

## Passo B: Checkout envia para a fila

### O que estamos usando e o motivo
Depois da transação, o checkout manda `{ usuarioId, pedidoId }` para a fila. Mandamos só as chaves, não o pedido inteiro: o processador lê o estado **atual** no banco.

Se o envio para a fila falhar depois da transação, o pedido fica `PENDENTE` para sempre. Em produção, isso se resolve com o padrão *outbox* (DynamoDB Streams → fila). Aqui deixamos registrado como limitação conhecida.

### Comandos
```bash
npm install --save-dev @aws-sdk/client-sqs @aws-sdk/client-sns
```

### Código (`lambda/pedidos/index.ts`, alterações)
```typescript
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';

const sqs = new SQSClient({});

// no lugar do comentário "Fase 7" dentro de checkout():
await sqs.send(new SendMessageCommand({
  QueueUrl: process.env.FILA_PAGAMENTOS!,
  MessageBody: JSON.stringify({ usuarioId, pedidoId }),
}));
```

---

## Passo C: Lambda processadora de pagamento

### O que estamos usando e o motivo
- **Regra de pagamento simulada e previsível:** pedidos acima de R$ 1.000,00 são recusados. Assim dá para testar os dois caminhos de propósito.
- **Idempotência:** o SQS garante entrega "pelo menos uma vez", então a mesma mensagem pode chegar duas vezes. O `UpdateCommand` só muda o status **se ainda estiver `PENDENTE`**. Na segunda vez a condição falha e ignoramos a mensagem, sem cobrar duas vezes e sem dois e-mails.
- **Compensação:** se o pagamento for recusado, devolvemos o estoque na mesma transação que marca `RECUSADO`.
- **`reportBatchItemFailures`:** a Lambda recebe várias mensagens de uma vez e devolve só as que falharam. As que deram certo não são reprocessadas.

### Código (`lambda/pagamento/index.ts`)
```typescript
import type { SQSHandler, SQSBatchItemFailure } from 'aws-lambda';
import { GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { db, nomeTabela } from '../compartilhado/dynamo';
import { chaves } from '../compartilhado/chaves';

const sns = new SNSClient({});
export const LIMITE_APROVACAO = 100_000; // R$ 1.000,00 em centavos

export const handler: SQSHandler = async (evento) => {
  const falhas: SQSBatchItemFailure[] = [];
  for (const mensagem of evento.Records) {
    try {
      await processar(JSON.parse(mensagem.body));
    } catch (erro) {
      console.error('Falha no pedido', mensagem.body, erro);
      falhas.push({ itemIdentifier: mensagem.messageId });
    }
  }
  return { batchItemFailures: falhas };
};

async function processar({ usuarioId, pedidoId }: { usuarioId: string; pedidoId: string }) {
  const chave = chaves.pedido(usuarioId, pedidoId);
  const { Item: pedido } = await db.send(new GetCommand({ TableName: nomeTabela(), Key: chave }));
  if (!pedido || pedido.status !== 'PENDENTE') return; // já processado (mensagem duplicada)

  const aprovado = pedido.totalCentavos <= LIMITE_APROVACAO;
  const novoStatus = aprovado ? 'PAGO' : 'RECUSADO';

  const mudarStatus = {
    Update: {
      TableName: nomeTabela(),
      Key: chave,
      UpdateExpression: 'SET #s = :novo, processadoEm = :agora',
      ConditionExpression: '#s = :pendente', // idempotência
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':novo': novoStatus, ':pendente': 'PENDENTE', ':agora': new Date().toISOString() },
    },
  };
  // Recusado: devolve o estoque (compensação)
  const devolverEstoque = aprovado ? [] : pedido.itens.map((i: { produtoId: string; quantidade: number }) => ({
    Update: {
      TableName: nomeTabela(),
      Key: chaves.produto(i.produtoId),
      UpdateExpression: 'SET estoque = estoque + :q',
      ConditionExpression: 'attribute_exists(PK)', // não recria produto apagado
      ExpressionAttributeValues: { ':q': i.quantidade },
    },
  }));

  try {
    await db.send(new TransactWriteCommand({ TransactItems: [mudarStatus, ...devolverEstoque] }));
  } catch (e) {
    if ((e as Error).name !== 'TransactionCanceledException') throw e; // erro de verdade: volta para a fila
    // CancellationReasons[0] é o item do pedido: se a condição dele falhou, já foi processado
    const motivos = (e as { CancellationReasons?: { Code?: string }[] }).CancellationReasons ?? [];
    if (motivos[0]?.Code === 'ConditionalCheckFailed') return; // mensagem duplicada
    // Algum produto foi apagado: marca o pedido sem devolver estoque
    await db.send(new TransactWriteCommand({ TransactItems: [mudarStatus] }));
  }

  const valor = (pedido.totalCentavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  await sns.send(new PublishCommand({
    TopicArn: process.env.TOPICO_NOTIFICACOES!,
    Subject: `Pedido ${aprovado ? 'aprovado' : 'recusado'}`,
    Message: aprovado
      ? `Pagamento do pedido ${pedidoId} (${valor}) aprovado.`
      : `Pagamento do pedido ${pedidoId} (${valor}) recusado. O estoque foi devolvido.`,
    MessageAttributes: { usuarioId: { DataType: 'String', StringValue: usuarioId } },
  }));
}
```

---

## Passo D: Ligar tudo na stack

### O que estamos usando e o motivo
O `SqsEventSource` faz a Lambda "escutar" a fila: o serviço Lambda consulta a fila e invoca a função com lotes de mensagens. Esse polling é gratuito e não conta como invocação extra.

O e-mail vem por **contexto do CDK** (`-c emailNotificacao=...`), não fica no código nem no Git.

### Código (na stack principal)
```typescript
import { SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { Pedidos } from './constructs/pedidos';

const filaPedidos = new Pedidos(this, 'FilaPedidos', {
  emailNotificacao: this.node.tryGetContext('emailNotificacao'),
});

// a Lambda "pedidos" da Fase 6 ganha a URL da fila e permissão de envio
pedidos.addEnvironment('FILA_PAGAMENTOS', filaPedidos.fila.queueUrl);
filaPedidos.fila.grantSendMessages(pedidos);

const pagamento = criarFuncao(this, 'Pagamento', 'pagamento/index.ts', {
  ...ambiente,
  TOPICO_NOTIFICACOES: filaPedidos.topico.topicArn,
});
banco.tabela.grantReadWriteData(pagamento);
filaPedidos.topico.grantPublish(pagamento);
pagamento.addEventSource(new SqsEventSource(filaPedidos.fila, {
  batchSize: 5,
  reportBatchItemFailures: true,
}));
```

---

## Passo E: Testes

### Código (`test/pagamento.test.ts`)
```typescript
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { handler } from '../lambda/pagamento/index';

process.env.TABELA = 'tabela-teste';
process.env.TOPICO_NOTIFICACOES = 'arn:aws:sns:us-east-1:123:teste';
const dbMock = mockClient(DynamoDBDocumentClient);
const snsMock = mockClient(SNSClient);

const mensagem = (id = 'm1') => ({
  Records: [{ messageId: id, body: JSON.stringify({ usuarioId: 'c1', pedidoId: 'p1' }) }],
}) as any;

const executar = (ev: any) => (handler as any)(ev, {} as any, () => {});

function pedido(totalCentavos: number, status = 'PENDENTE') {
  return { Item: { status, totalCentavos, itens: [{ produtoId: 'x', quantidade: 1 }] } };
}

beforeEach(() => {
  dbMock.reset();
  snsMock.reset();
  dbMock.on(TransactWriteCommand).resolves({});
  snsMock.on(PublishCommand).resolves({});
});

test('pedido barato é aprovado e notificado', async () => {
  dbMock.on(GetCommand).resolves(pedido(5000));
  const r = await executar(mensagem());
  expect(r.batchItemFailures).toEqual([]);
  const itens = dbMock.commandCalls(TransactWriteCommand)[0].args[0].input.TransactItems!;
  expect(itens).toHaveLength(1);
  expect(itens[0].Update!.ExpressionAttributeValues![':novo']).toBe('PAGO');
  expect(snsMock.commandCalls(PublishCommand)[0].args[0].input.Subject).toBe('Pedido aprovado');
});

test('pedido caro é recusado e o estoque é devolvido', async () => {
  dbMock.on(GetCommand).resolves(pedido(200_000));
  await executar(mensagem());
  const itens = dbMock.commandCalls(TransactWriteCommand)[0].args[0].input.TransactItems!;
  expect(itens[0].Update!.ExpressionAttributeValues![':novo']).toBe('RECUSADO');
  expect(itens[1].Update!.UpdateExpression).toContain('estoque + :q');
});

test('mensagem duplicada é ignorada', async () => {
  dbMock.on(GetCommand).resolves(pedido(5000, 'PAGO'));
  await executar(mensagem());
  expect(dbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  expect(snsMock.commandCalls(PublishCommand)).toHaveLength(0);
});

test('erro inesperado devolve a mensagem para a fila', async () => {
  dbMock.on(GetCommand).rejects(new Error('rede caiu'));
  const r = await executar(mensagem('m42'));
  expect(r.batchItemFailures).toEqual([{ itemIdentifier: 'm42' }]);
});
```

No `test/pedidos.test.ts` da Fase 6, acrescente o mock do SQS:
```typescript
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
const sqsMock = mockClient(SQSClient);
// no beforeEach:
sqsMock.reset();
sqsMock.on(SendMessageCommand).resolves({});
// no teste de sucesso:
expect(sqsMock.commandCalls(SendMessageCommand)).toHaveLength(1);
```

---

## Passo F: Testar no ar 🔒 conta
```bash
npx cdk deploy -c emailNotificacao=seu-email@exemplo.com
```
1. Confirme a assinatura no e-mail "AWS Notification - Subscription Confirmation".
2. Faça um pedido pequeno: em poucos segundos a tela de pedidos mostra `PAGO` e chega o e-mail.
3. Faça um pedido acima de R$ 1.000: ele vira `RECUSADO` e o estoque volta.

> Coloque o e-mail no `cdk.json` (em `"context"`) para não precisar digitá-lo em todo deploy. Mas não faça commit dele se o repositório for público.

---

## Desafio extra (opcional): e-mail só para o comprador
O SNS aceita **filter policy** na assinatura. Na Lambda de pós-confirmação (Fase 1), dá para inscrever o e-mail do usuário no tópico com o filtro `{ "usuarioId": ["<sub>"] }`. Como a publicação já manda o atributo `usuarioId`, cada pessoa recebe só os próprios avisos. Custo: zero, mas cada usuário precisa confirmar a assinatura uma vez. Permissões necessárias: `sns:Subscribe` no tópico, e o ARN do tópico como variável de ambiente da Lambda de pós-confirmação.
