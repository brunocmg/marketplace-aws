# Fase 8: Monitoramento e controle de custos (CloudWatch + Budgets)

Um painel para ver a saúde do sistema, alarmes que avisam quando algo quebra e um orçamento que avisa **antes** de a conta cobrar algo. Tudo dentro dos limites gratuitos.

> **Faça o Passo C (Budgets) assim que a conta voltar**, mesmo antes das outras fases. É a rede de proteção do projeto inteiro.

---

## Passo A: Dashboard

### O que estamos usando e o motivo
O **CloudWatch Dashboard** junta gráficos de vários serviços numa tela só. São grátis até 3 dashboards com até 50 métricas cada. As métricas padrão de Lambda, API Gateway, SQS e DynamoDB já existem e são gratuitas: só montamos a visualização.

O gráfico de **capacidade consumida** do DynamoDB, com uma linha no limite provisionado (5), mostra o quão perto você está do *throttling*.

### Código (`lib/constructs/monitoramento.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

export interface MonitoramentoProps {
  funcoes: Record<string, lambda.IFunction>;
  httpApi: apigw.HttpApi;
  fila: sqs.IQueue;
  dlq: sqs.IQueue;
  tabela: dynamodb.ITable;
  emailAlerta?: string;
  orcamentoMensalUsd?: number;
}

export class Monitoramento extends Construct {
  constructor(scope: Construct, id: string, props: MonitoramentoProps) {
    super(scope, id);

    const periodo = cdk.Duration.minutes(5);
    const funcoes = Object.entries(props.funcoes);

    new cloudwatch.Dashboard(this, 'Painel', {
      dashboardName: 'marketplace',
      widgets: [
        [
          new cloudwatch.GraphWidget({
            title: 'API: requisições e erros',
            left: [props.httpApi.metricCount({ period: periodo })],
            right: [
              props.httpApi.metricClientError({ period: periodo }),
              props.httpApi.metricServerError({ period: periodo }),
            ],
          }),
          new cloudwatch.GraphWidget({
            title: 'API: latência p90 (ms)',
            left: [props.httpApi.metricLatency({ period: periodo, statistic: 'p90' })],
          }),
        ],
        [
          new cloudwatch.GraphWidget({
            title: 'Lambdas: erros',
            left: funcoes.map(([nome, f]) => f.metricErrors({ period: periodo, label: nome })),
          }),
          new cloudwatch.GraphWidget({
            title: 'Lambdas: duração p90 (ms)',
            left: funcoes.map(([nome, f]) => f.metricDuration({ period: periodo, statistic: 'p90', label: nome })),
          }),
        ],
        [
          new cloudwatch.GraphWidget({
            title: 'Fila de pagamentos',
            left: [
              props.fila.metricApproximateNumberOfMessagesVisible({ period: periodo, label: 'na fila' }),
              props.dlq.metricApproximateNumberOfMessagesVisible({ period: periodo, label: 'DLQ' }),
            ],
          }),
          new cloudwatch.GraphWidget({
            title: 'DynamoDB: capacidade consumida (por segundo)',
            left: [
              new cloudwatch.MathExpression({
                expression: 'r / 300', label: 'leitura',
                usingMetrics: { r: props.tabela.metricConsumedReadCapacityUnits({ period: periodo, statistic: 'Sum' }) },
              }),
              new cloudwatch.MathExpression({
                expression: 'w / 300', label: 'escrita',
                usingMetrics: { w: props.tabela.metricConsumedWriteCapacityUnits({ period: periodo, statistic: 'Sum' }) },
              }),
            ],
            leftAnnotations: [{ value: 5, label: 'limite provisionado', color: '#d62728' }],
          }),
        ],
      ],
    });

    // Passo B e C continuam aqui
  }
}
```

---

## Passo B: Alarmes

### O que estamos usando e o motivo
O dashboard só ajuda se alguém olhar. **Alarmes** avisam por e-mail, via um tópico SNS só de alertas. O CloudWatch dá **10 alarmes grátis**, e usamos 3:

| Alarme | Por que importa |
|---|---|
| DLQ com mensagem | um pedido falhou 3 vezes e ficou parado |
| API com 5+ erros 5xx em 5 min | algo quebrou no backend |
| Alguma Lambda com 5+ erros em 5 min | idem, em qualquer função |

`treatMissingData: NOT_BREACHING`: sem tráfego não há dados, e isso não é problema.

### Código (continuação do construct, no lugar do comentário)
```typescript
const alertas = new sns.Topic(this, 'Alertas', { displayName: 'Marketplace - alertas' });
if (props.emailAlerta) alertas.addSubscription(new subs.EmailSubscription(props.emailAlerta));
const avisar = new actions.SnsAction(alertas);

const alarmar = (id: string, metrica: cloudwatch.IMetric, limite: number, descricao: string) => {
  const alarme = new cloudwatch.Alarm(this, id, {
    metric: metrica,
    threshold: limite,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    alarmDescription: descricao,
  });
  alarme.addAlarmAction(avisar);
};

alarmar('DlqComMensagem',
  props.dlq.metricApproximateNumberOfMessagesVisible({ period: periodo, statistic: 'Maximum' }),
  1, 'Pagamento falhou 3 vezes e foi para a DLQ');

alarmar('Api5xx', props.httpApi.metricServerError({ period: periodo, statistic: 'Sum' }),
  5, 'API com erros 5xx');

// Uma expressão soma os erros de todas as Lambdas: 1 alarme em vez de 1 por função
alarmar('LambdasComErro', new cloudwatch.MathExpression({
  expression: funcoes.map((_, i) => `e${i}`).join(' + '),
  usingMetrics: Object.fromEntries(funcoes.map(([, f], i) => [`e${i}`, f.metricErrors({ period: periodo, statistic: 'Sum' })])),
  period: periodo,
  label: 'erros (todas as Lambdas)',
}), 5, 'Lambdas com erro');
```

---

## Passo C: Orçamento (AWS Budgets)

### O que estamos usando e o motivo
O **AWS Budgets** compara o gasto real (e a **previsão** do mês) com um limite e avisa por e-mail. Contas têm até 2 orçamentos sem custo. Criamos um de **US$ 1/mês** com três avisos:
- gasto real passou de 50% (US$ 0,50);
- gasto real passou de 100%;
- **previsão** do mês passou de 100%: avisa *antes* de acontecer.

Orçamento **avisa, não bloqueia**. Se um alerta chegar, rode `npx cdk destroy` e investigue no Cost Explorer (filtre pela tag `projeto`, criada na Fase 1, Passo H).

### Código (continuação do construct)
```typescript
if (props.emailAlerta) {
  const assinantes = [{ subscriptionType: 'EMAIL', address: props.emailAlerta }];
  const aviso = (tipo: 'ACTUAL' | 'FORECASTED', percentual: number) => ({
    notification: {
      notificationType: tipo,
      comparisonOperator: 'GREATER_THAN',
      threshold: percentual,
      thresholdType: 'PERCENTAGE',
    },
    subscribers: assinantes,
  });

  new budgets.CfnBudget(this, 'Orcamento', {
    budget: {
      budgetName: 'marketplace-mensal',
      budgetType: 'COST',
      timeUnit: 'MONTHLY',
      budgetLimit: { amount: props.orcamentoMensalUsd ?? 1, unit: 'USD' },
    },
    notificationsWithSubscribers: [aviso('ACTUAL', 50), aviso('ACTUAL', 100), aviso('FORECASTED', 100)],
  });
}
```

> O orçamento vale para a **conta inteira**, não só para esta stack. É isso que queremos: pega também esquecimentos fora do projeto.

### Código (na stack principal, no final)
```typescript
import { Monitoramento } from './constructs/monitoramento';

new Monitoramento(this, 'Monitoramento', {
  funcoes: { produtos, imagens: uploadImagem, carrinho, pedidos, pagamento },
  httpApi: api.httpApi,
  fila: filaPedidos.fila,
  dlq: filaPedidos.dlq,
  tabela: banco.tabela,
  emailAlerta: this.node.tryGetContext('emailAlerta') ?? this.node.tryGetContext('emailNotificacao'),
});
```

---

## Passo D: Testes (incluindo os limites grátis)

### Código (`test/monitoramento.test.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Template } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App({ context: { emailAlerta: 'teste@exemplo.com' } });
const template = Template.fromStack(new ServerlessMarketplaceStack(app, 'Teste'));

test('no máximo 10 alarmes (limite grátis)', () => {
  const alarmes = Object.keys(template.findResources('AWS::CloudWatch::Alarm')).length;
  expect(alarmes).toBeLessThanOrEqual(10);
});

test('orçamento de US$ 1 com aviso de previsão', () => {
  template.hasResourceProperties('AWS::Budgets::Budget', {
    Budget: { BudgetLimit: { Amount: 1, Unit: 'USD' }, BudgetType: 'COST', TimeUnit: 'MONTHLY' },
  });
});

test('todo log group tem retenção', () => {
  const grupos = Object.values(template.findResources('AWS::Logs::LogGroup')) as any[];
  expect(grupos.length).toBeGreaterThan(0);
  for (const g of grupos) expect(g.Properties.RetentionInDays).toBeDefined();
});
```

---

## Passo E: Proteções extras no console 🔒 conta
Estas são configurações da conta (não da stack), feitas uma vez só:
1. **Billing → Billing preferences → "Receive Free Tier usage alerts"**: avisa quando um serviço chega a 85% do limite grátis.
2. **Cost Anomaly Detection** (grátis): detecta gastos fora do padrão.
3. **IAM**: use um usuário ou SSO para o dia a dia, com MFA no usuário root.

### Comandos
```bash
npx cdk deploy -c emailNotificacao=seu-email@exemplo.com
```
Confirme as **duas** assinaturas de e-mail (notificações de pedido e alertas) e abra o dashboard `marketplace` no CloudWatch.
