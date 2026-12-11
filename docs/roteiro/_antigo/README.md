# Roteiro do Serverless Marketplace

Roteiro em fases, no mesmo formato do guia da Fase 1: cada **Passo** tem "o que estamos usando e o motivo", comandos e código. O nome de cada passo serve de mensagem de commit.

> **Código validado** (26/11/2026): juntando todas as fases numa cópia do projeto, `tsc`, `npm test` (33 testes), `cdk synth` e o build do frontend passam sem conta AWS. Os passos 🔒 conta (deploy real) ainda não foram testados.

> Este roteiro foi montado antes de recebermos o resto do guia oficial. Quando ele chegar, compare fase a fase e ajuste. A estrutura (constructs separados por domínio, uma stack só) foi pensada para ser fácil de adaptar.

## Fases

| Fase | Arquivo | Serviços | Custo |
|---|---|---|---|
| 0 | (feita) Conta, CLI, CDK bootstrap | AWS CLI, CDK | grátis |
| 1 | [Identidade (continuação)](fase-01-identidade-continuacao.md) | Cognito, Lambda, IAM | grátis |
| 2 | [Banco single-table](fase-02-banco.md) | DynamoDB | grátis (always free) |
| 3 | [API de produtos](fase-03-api-produtos.md) | API Gateway HTTP API, Lambda, JWT | centavos* |
| 4 | [Frontend estático](fase-04-frontend.md) | S3, CloudFront, React + Vite | grátis / centavos* |
| 5 | [Imagens de produtos](fase-05-imagens.md) | S3 (URL pré-assinada), CloudFront | centavos* |
| 6 | [Carrinho e pedidos](fase-06-carrinho-pedidos.md) | DynamoDB (transações), Lambda | grátis |
| 7 | [Pagamento assíncrono](fase-07-pagamento-assincrono.md) | SQS, DLQ, SNS (e-mail) | grátis (always free) |
| 8 | [Monitoramento e custos](fase-08-monitoramento-custos.md) | CloudWatch, AWS Budgets | grátis dentro dos limites |
| 9 | [Domínio próprio](fase-09-dominio.md) | Route 53, ACM | **pago: só documentado** |
| 10 | [Encerramento e portfólio](fase-10-encerramento.md) | GitHub Actions, README | grátis |

\* "Centavos" = serviços que **não** estão no "always free". Desde julho de 2025, contas novas da AWS não têm mais o free tier de 12 meses: ganham créditos (US$ 100 a 200) num plano gratuito de 6 meses. Com o tráfego de um projeto de estudo, API Gateway e S3 ficam em frações de centavo, cobertas pelos créditos.

## Regras para o projeto ficar sem custo

1. **Nada de VPC/NAT Gateway, RDS, ElastiCache, OpenSearch, KMS com chave própria ou Secrets Manager.** São os vilões de custo. Configuração vai no SSM Parameter Store (padrão = grátis) ou em variáveis de ambiente.
2. **DynamoDB em modo PROVISIONED com capacidade baixa** (o always free cobre 25 RCU + 25 WCU somando tabela e índices). Sem auto scaling, porque ele cria alarmes do CloudWatch.
3. **Todo log com retenção curta** (1 semana). Log sem retenção fica guardado para sempre e é cobrado por GB.
4. **E-mail pelo SNS** (1.000 e-mails/mês grátis), não pelo SES.
5. **CloudFront com o domínio padrão** (`xxxx.cloudfront.net`). Route 53 custa US$ 0,50/mês por zona e o domínio custa por ano, então fica só documentado (Fase 9).
6. **Pagamento é simulado.** Nenhum gateway real.
7. **AWS Budgets com alerta em US$ 1** (Fase 8, mas crie assim que tiver conta).
8. **`removalPolicy: DESTROY` em tudo**, e `npx cdk destroy` quando parar de estudar. O projeto final fica "no ar" só enquanto você testa. O README explica isso (Fase 10).

## Dá para fazer sem conta AWS?

**Sim, quase tudo.** Só o deploy real precisa de conta. Avisos de "aqui precisa de conta" aparecem nos passos com o selo **🔒 conta**.

| O que | Precisa de conta? | Como |
|---|---|---|
| Escrever a infraestrutura | não | `npx cdk synth` gera o CloudFormation localmente (stack sem `env` = não consulta a conta) |
| Testar a infraestrutura | não | `aws-cdk-lib/assertions` + Jest (`npm test`) |
| Testar as Lambdas | não | Jest + `aws-sdk-client-mock` (finge o SDK da AWS) |
| Testar com banco de verdade | não | DynamoDB Local em Docker (opcional, Fase 2) |
| Frontend | não | `npm run dev` com a API simulada (Fase 4) |
| Ver o site no ar, receber e-mail, login real | **sim** | `npx cdk deploy` |

Então: pode seguir as fases sem conta. Quando a conta voltar, faça um deploy por fase para validar de verdade. O primeiro deploy (que valida a Fase 1 inteira) é o mais importante.

## Arquitetura final

```
                 ┌──────────────┐
 navegador ────▶ │  CloudFront  │──▶ S3 (site React)  /  S3 (imagens/*)
     │           └──────────────┘
     │ JWT (Cognito)
     ▼
 ┌──────────────┐    ┌─────────┐    ┌───────────┐
 │ HTTP API     │──▶ │ Lambdas │──▶ │ DynamoDB  │  (single-table)
 │ (JWT auth)   │    └────┬────┘    └───────────┘
 └──────────────┘         │ checkout
                          ▼
                     ┌─────────┐    ┌──────────────┐    ┌─────┐
                     │   SQS   │──▶ │ Lambda       │──▶ │ SNS │──▶ e-mail
                     │ (+ DLQ) │    │ pagamento    │    └─────┘
                     └─────────┘    └──────────────┘
 Cognito (cadastro/login, grupos cliente/vendedor)  ·  CloudWatch + Budgets
```

## Estrutura de pastas ao final

```
bin/serverless-marketplace.ts
lib/serverless-marketplace-stack.ts
lib/constructs/
  autenticacao.ts   banco.ts   funcao.ts   api.ts
  frontend.ts       imagens.ts pedidos.ts  monitoramento.ts
lambda/
  compartilhado/    (http.ts, dynamo.ts)
  pos-confirmacao/  produtos/  imagens/  carrinho/  pedidos/  pagamento/
frontend/           (projeto Vite + React, package.json próprio)
test/               (testes de infraestrutura e das Lambdas)
docs/roteiro/       (este roteiro)
```
