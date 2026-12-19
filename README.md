# Serverless Marketplace on AWS

**English** · [Português](#português)

![AWS CDK](https://img.shields.io/badge/AWS%20CDK-TypeScript-232F3E?logo=amazonwebservices) ![Terraform](https://img.shields.io/badge/Terraform-ECS%20%2B%20RDS-7B42BC?logo=terraform) ![React](https://img.shields.io/badge/React-Vite%20%2B%20Amplify-61DAFB?logo=react) ![License: MIT](https://img.shields.io/badge/License-MIT-green)

A full marketplace built **100% serverless on AWS** and written as code with the **AWS CDK in TypeScript**. Customers and sellers sign up, sellers publish products with photos, and customers fill a cart and place orders. Payment is **processed asynchronously** through a queue, and the customer gets an e-mail when the order is approved.

It was built by following the study guide of the **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. Everything was designed to stay in the **AWS Free Tier**: the stack was deployed, tested and recorded, then destroyed, so the project costs **zero** today.

![Serverless architecture](docs/images/architecture.png)

<!-- MEDIA: order-flow.gif (order PENDING → APPROVED in "My orders") -->
<!-- MEDIA: showcase.png (product showcase) -->

## Contents

- [What it does](#what-it-does)
- [How an order flows](#how-an-order-flows)
- [The original guide](#the-original-guide)
- [Additions beyond the guide](#additions-beyond-the-guide)
- [Cost and security](#cost-and-security)
- [What I would do differently in production](#what-i-would-do-differently-in-production)
- [Tech stack and project structure](#tech-stack-and-project-structure)
- [Run it yourself](#run-it-yourself)
- [Credits and license](#credits-and-license)

## What it does

- **Sign up and sign in** with Amazon Cognito. Each user is placed in the `customer` or `seller` group automatically after confirming the e-mail.
- **Sellers** publish products (6 fixed categories) and upload a photo straight to S3 with a presigned POST (images only, up to 2 MB).
- **Everyone** browses the showcase with category and seller filters, pagination and a product detail view. Visitors see "Sign in to buy".
- **Customers** manage a cart, place an order and follow its status in "My orders".
- **Payment** is simulated by a Lambda that reads the orders queue and moves the order from `PENDING` to `APPROVED`.
- **E-mail** "Your order was approved!" goes only to the customer who placed the order.
- **Monitoring:** a CloudWatch dashboard (Lambda, DynamoDB, SQS), an alarm when a message reaches the dead-letter queue and AWS Budgets alerts.

## How an order flows

1. The customer clicks **Place order**. The request goes through CloudFront (`/api/*`) to the HTTP API, which checks the Cognito token.
2. The `CreateOrder` Lambda reads the **current price** of each product, then saves the order as `PENDING` and empties the cart in **one DynamoDB transaction** (all or nothing).
3. It sends an "order created" message to **SQS** and answers right away: the customer doesn't wait for the payment.
4. `ProcessPayment` is triggered by the queue (event source mapping, one message at a time) and simulates the payment.
5. The order becomes `APPROVED` in DynamoDB (idempotent: a retry never approves twice).
6. A message goes to **SNS**, which e-mails only that customer (subscription filter by `userId`).

If a message fails 3 times, it moves to a **dead-letter queue** and a CloudWatch alarm sends an e-mail.

<!-- MEDIA: order-email.png ("Your order ... was approved!") -->
<!-- MEDIA: dashboard.png (CloudWatch dashboard) -->

## The original guide

The guide ([English translation](docs/guide/official-guide.pdf) · [original in Portuguese](docs/guide/guia-oficial.pdf)) lists what to build, phase by phase. This is how each item became code:

| Phase | What the guide asks | How it was built |
|---|---|---|
| **0 · Foundations** | IAM user with least privilege, CDK skeleton, $1 and $5 budgets, billing alarm | Dev IAM user with MFA (root protected with MFA and kept out of daily use), one execution role per Lambda with only the actions it needs, `BillingGuard` stack deployed **first** |
| **1 · Identity and frontend** | Cognito with customer/seller groups, static site on S3 behind CloudFront with OAC, sign-in with Amplify | `Auth` construct with a post-confirmation Lambda; private bucket + CloudFront with Origin Access Control; React (Vite) app with Amplify |
| **2 · Catalog** | Single-table DynamoDB with a category GSI, image bucket with presigned uploads, HTTP API with Cognito authorizer, showcase and seller screens | Table `Marketplace` (`PK`/`SK`) + `CategoryIndex`; private image bucket; `GET /products`, `POST /products`, `POST /products/{productId}/image` |
| **3 · Cart and orders** | Cart and orders in the same table, status GSI, orders Lambda that saves `PENDING` and publishes to SQS, checkout screen | `USER#` / `CART#` / `ORDER#` items, `StatusIndex` (`status` + `createdAt`), `POST /orders`, checkout screen |
| **4 · Async processing** | SQS, consumer Lambda that simulates payment and sets `APPROVED`, SNS e-mail | Queue `marketplace-orders`, `ProcessPayment` Lambda, topic `marketplace-order-approved` |
| **5 · Distribution and observability** | CloudFront (optionally in front of the API too), Route 53 domain, CloudWatch dashboard | The optional part was done: site, photos and API on one CloudFront address. Route 53 is **coded but switched off** (`-c domain=...`) to keep the cost at zero. Dashboard `marketplace` with 7 widgets |
| **6 · Bonus** | Second environment with Terraform: ECS/Fargate in a public subnet (no NAT) and Single-AZ RDS, recorded and then destroyed | `terraform/`: VPC with 2 public subnets, Fargate task with a public IP, RDS PostgreSQL 17 with the password managed in Secrets Manager. Applied for a few hours, tested and destroyed |

![Phase 6 architecture](docs/images/architecture-phase6.png)

<!-- MEDIA: phase6-health.png (GET /health showing the PostgreSQL version) -->

## Additions beyond the guide

The guide says *what* to build. These are the extras I added, each for a concrete reason:

| Addition | Why |
|---|---|
| **Two fixes to the guide's code** | The post-confirmation Lambda was never attached to Cognito, and it read `custom:perfil` while the attribute created was `custom:role`. Without these fixes, sign-up wouldn't assign groups. |
| **Checkout safety** | The order uses the product's current price (never the browser's), and saving the order + emptying the cart is one transaction, so a double click returns `409` instead of a duplicate order. |
| **Cart stored in the table** with `GET /cart`, `PUT /cart/{productId}`, `DELETE /cart/{productId}` | The guide models `CART#` items but has no cart routes. Limits (20 products, 10 units each) keep the checkout within one DynamoDB transaction. |
| **"My orders"** (`GET /orders` + screen) | Makes the asynchronous processing visible: the order shows `PENDING` and then `APPROVED`. |
| **Per-customer e-mail** | Each customer is subscribed to the SNS topic at sign-up with a filter by `userId`, so nobody receives other people's orders. |
| **Dead-letter queue + alarm** | A broken message stops after 3 attempts instead of retrying for days, and the alarm e-mails me when it happens. |
| **Photos served by CloudFront** (`products/*`, OAC) | The image bucket stays private and the photos get HTTPS and caching. |
| **Upload limits** | Presigned POST accepts only images up to 2 MB, and S3 rejects anything else. |
| **API throttling (10 req/s), CORS and fixed categories** | Throttling caps the cost of a pay-per-request API; CORS allows local development; fixed categories keep the filter reliable. |
| **`autoDeleteObjects` on the buckets** | Lets `cdk destroy` remove buckets that still have files, which is essential for a deploy-test-destroy project. |
| **Container API for Phase 6** | The guide doesn't say what the container runs. A small Node.js API reading products from PostgreSQL shows the network, the container and the database working together. |
| **Architecture diagrams** | Source in [`docs/images/architecture.drawio`](docs/images/architecture.drawio). |

## Cost and security

- **Free Tier by design:** Lambda, DynamoDB **provisioned** at 5/5 for the table and each GSI (15 of the 25 free RCU/WCU), SQS, SNS, Cognito and CloudFront. No NAT Gateway and no always-on servers.
- **Guarded from day one:** the `BillingGuard` stack ($1 and $5 budgets + `EstimatedCharges` alarm) was the first thing deployed. After the tests, everything was destroyed.
- **Paid items stay off:** the Route 53 domain code only runs with `-c domain=...`, which is never used. Phase 6 (RDS, Fargate, Secrets Manager) lived for a few hours and was destroyed the same day.
- **Least privilege:** every Lambda has its own role with only the DynamoDB/S3/SQS/SNS actions it uses, and the ECS execution role can only pull its own image, read its own secret and write its own logs.
- **Nothing public that doesn't need to be:** both buckets are private behind CloudFront with OAC; sellers upload with a short-lived presigned POST and never get credentials; the database has no public IP and only accepts the container's security group.
- **Authorization twice:** the API Gateway authorizer validates the token, and each Lambda checks the user's group (`403` for the wrong role).
- **No secrets in the repo:** e-mails and account IDs come in as CDK context (`-c alertEmail=...`), and the database password is generated by RDS and read by ECS from Secrets Manager.

## What I would do differently in production

- **Catalog listing:** the "all products" view uses a paginated `Scan` (fine for a demo). In production it would be a dedicated GSI.
- **Order → queue consistency:** if sending to SQS fails after the transaction, the order stays `PENDING`. DynamoDB Streams or the outbox pattern would fix that.
- **E-mails:** SES instead of SNS, so customers don't need to confirm a subscription.
- **Real payments:** e.g. Stripe in test mode with a webhook. Only the payment Lambda would change, because the queue already isolates it.
- **Phase 6:** an Application Load Balancer with HTTPS and tasks in private subnets, instead of a public IP on port 8080.
- **Automated tests and CI/CD:** left out on purpose to keep this a focused study project. They would be the next step.

## Tech stack and project structure

**AWS:** CDK (TypeScript), Lambda (Node.js 22), API Gateway HTTP API, DynamoDB, S3, CloudFront, Cognito, SQS, SNS, CloudWatch, AWS Budgets, IAM · **Phase 6:** Terraform, VPC, ECS Fargate, ECR, RDS PostgreSQL, Secrets Manager · **Frontend:** React, Vite, AWS Amplify · **Container:** Node.js, Docker.

```
bin/            CDK entry point: BillingGuard and ServerlessMarketplace stacks
lib/            stacks and constructs (auth, frontend, database, images, api, queue, payment, notifications, monitoring, domain)
lambda/         one folder per Lambda + shared helpers
frontend/       React app (showcase, seller form, cart, my orders)
terraform/      Phase 6: network, database, container (ECS)
container/      Phase 6: Node.js API run by ECS
docs/guide/     the study guide, the progress log and the glossary (in Portuguese)
docs/images/    diagrams and media
```

## Run it yourself

> ⚠️ This creates real resources in your AWS account. Most of them are in the Free Tier, but check your own account and **destroy everything at the end**.

Requirements: Node.js 22, AWS CLI with a profile, and AWS CDK (`npx cdk`).

```bash
npm ci
npx cdk synth                                    # generates CloudFormation, no account needed
npx cdk bootstrap                                # once per account/region
npx cdk deploy BillingGuard -c alertEmail=you@example.com
npx cdk deploy ServerlessMarketplace -c alertEmail=you@example.com
```

Then publish the site with the stack outputs:

```bash
cp frontend/.env.example frontend/.env           # fill in UserPoolId and UserPoolClientId
cd frontend && npm ci && npm run build
aws s3 sync dist s3://<SiteBucketName> --delete  # open <SiteUrl>
```

Clean up:

```bash
npx cdk destroy ServerlessMarketplace -c alertEmail=you@example.com
# also delete the retained /aws/lambda/ServerlessMarketplace* log groups
```

Phase 6 (paid by the hour): see [`terraform/`](terraform/) and run `terraform destroy` right after the demo.

## Credits and license

- Study guide provided by the **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. The guide is theirs and isn't covered by this repository's license.
- Code under the [MIT License](LICENSE).

---

# Português

[English](#serverless-marketplace-on-aws) · **Português**

Um marketplace completo, **100% serverless na AWS**, escrito como código com o **AWS CDK em TypeScript**. Clientes e vendedores se cadastram, vendedores publicam produtos com foto, e clientes montam o carrinho e fazem pedidos. O pagamento é **processado de forma assíncrona** por uma fila, e o cliente recebe um e-mail quando o pedido é aprovado.

O projeto seguiu o guia de estudos do **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. Tudo foi pensado para ficar no **free tier da AWS**: a infraestrutura foi implantada, testada e gravada, e depois destruída. Hoje o projeto custa **zero**.

![Arquitetura serverless](docs/images/architecture.png)

## Sumário

- [O que ele faz](#o-que-ele-faz)
- [Como um pedido percorre o sistema](#como-um-pedido-percorre-o-sistema)
- [O guia original](#o-guia-original)
- [Adições além do guia](#adições-além-do-guia)
- [Custo e segurança](#custo-e-segurança)
- [O que eu faria diferente em produção](#o-que-eu-faria-diferente-em-produção)
- [Tecnologias e estrutura](#tecnologias-e-estrutura)
- [Como rodar](#como-rodar)
- [Créditos e licença](#créditos-e-licença)

## O que ele faz

- **Cadastro e login** com Amazon Cognito. Depois de confirmar o e-mail, cada usuário entra sozinho no grupo `customer` ou `seller`.
- **Vendedores** publicam produtos (6 categorias fixas) e enviam a foto direto para o S3 com um POST pré-assinado (só imagens, até 2 MB).
- **Todos** navegam pela vitrine, com filtros por categoria e por vendedor, paginação e detalhe do produto. Visitantes veem "Sign in to buy".
- **Clientes** usam o carrinho, fazem o pedido e acompanham o status em "My orders".
- **Pagamento** simulado por uma Lambda que lê a fila de pedidos e muda o pedido de `PENDING` para `APPROVED`.
- **E-mail** "Your order was approved!" só para o cliente que fez o pedido.
- **Monitoramento:** painel no CloudWatch (Lambda, DynamoDB, SQS), alarme quando uma mensagem cai na fila de mensagens mortas (DLQ) e alertas do AWS Budgets.

## Como um pedido percorre o sistema

1. O cliente clica em **Place order**. A requisição passa pelo CloudFront (`/api/*`) e chega à HTTP API, que confere o token do Cognito.
2. A Lambda `CreateOrder` lê o **preço atual** de cada produto, grava o pedido como `PENDING` e esvazia o carrinho numa **única transação** do DynamoDB (tudo ou nada).
3. Ela manda a mensagem "pedido criado" para o **SQS** e responde na hora: o cliente não espera o pagamento.
4. A fila dispara a `ProcessPayment` (event source mapping, uma mensagem por vez), que simula o pagamento.
5. O pedido vira `APPROVED` no DynamoDB, de forma idempotente: uma nova tentativa nunca aprova duas vezes.
6. Uma mensagem vai para o **SNS**, que manda o e-mail só para aquele cliente (filtro de inscrição por `userId`).

Se uma mensagem falhar 3 vezes, ela vai para a **DLQ**, e um alarme do CloudWatch manda um e-mail.

## O guia original

O guia ([original em português](docs/guide/guia-oficial.pdf) · [tradução em inglês](docs/guide/official-guide.pdf)) diz o que construir, fase por fase. Cada item virou código assim:

| Fase | O que o guia pede | Como foi feito |
|---|---|---|
| **0 · Fundamentos** | Usuário IAM com least privilege, esqueleto em CDK, budgets de US$ 1 e 5, alarme de cobrança | Usuário IAM de desenvolvimento com MFA (root protegido com MFA e fora do uso diário), uma role de execução por Lambda só com as ações de que ela precisa, stack `BillingGuard` implantada **primeiro** |
| **1 · Identidade e frontend** | Cognito com grupos cliente/vendedor, site estático no S3 atrás do CloudFront com OAC, login com Amplify | Construct `Auth` com Lambda de pós-confirmação; bucket privado + CloudFront com Origin Access Control; app React (Vite) com Amplify |
| **2 · Catálogo** | DynamoDB single-table com GSI por categoria, bucket de imagens com upload pré-assinado, HTTP API com Cognito Authorizer, vitrine e tela do vendedor | Tabela `Marketplace` (`PK`/`SK`) + `CategoryIndex`; bucket de imagens privado; `GET /products`, `POST /products`, `POST /products/{productId}/image` |
| **3 · Carrinho e pedidos** | Carrinho e pedidos na mesma tabela, GSI por status, Lambda de pedidos que grava `PENDING` e publica no SQS, tela de checkout | Itens `USER#` / `CART#` / `ORDER#`, `StatusIndex` (`status` + `createdAt`), `POST /orders`, tela de checkout |
| **4 · Processamento assíncrono** | SQS, Lambda consumidora que simula o pagamento e grava `APPROVED`, e-mail pelo SNS | Fila `marketplace-orders`, Lambda `ProcessPayment`, tópico `marketplace-order-approved` |
| **5 · Distribuição e observabilidade** | CloudFront (opcionalmente na frente da API também), domínio no Route 53, painel no CloudWatch | A parte opcional foi feita: site, fotos e API num único endereço do CloudFront. O Route 53 está **pronto, mas desligado** (`-c domain=...`), para o custo ficar zero. Painel `marketplace` com 7 gráficos |
| **6 · Bônus** | Segundo ambiente com Terraform: ECS/Fargate em subnet pública (sem NAT) e RDS Single-AZ, gravado e destruído | `terraform/`: VPC com 2 subnets públicas, task Fargate com IP público, RDS PostgreSQL 17 com a senha gerenciada no Secrets Manager. Ficou no ar por poucas horas, foi testado e destruído |

![Arquitetura da Fase 6](docs/images/architecture-phase6.png)

## Adições além do guia

O guia diz *o que* construir. Estes são os extras que acrescentei, cada um por um motivo concreto:

| Adição | Por quê |
|---|---|
| **Duas correções no código do guia** | A Lambda de pós-confirmação nunca era ligada ao Cognito, e lia `custom:perfil`, quando o atributo criado era `custom:role`. Sem isso, o cadastro não colocava ninguém em grupo. |
| **Checkout seguro** | O pedido usa o preço atual do produto (nunca o do navegador), e gravar o pedido e esvaziar o carrinho é uma transação só. Um clique duplo devolve `409` em vez de duplicar o pedido. |
| **Carrinho na tabela**, com `GET /cart`, `PUT /cart/{productId}` e `DELETE /cart/{productId}` | O guia modela os itens `CART#`, mas não tem rotas de carrinho. Os limites (20 produtos, 10 unidades de cada) fazem o checkout caber numa transação do DynamoDB. |
| **"My orders"** (`GET /orders` + tela) | Deixa o processamento assíncrono visível: o pedido aparece `PENDING` e depois `APPROVED`. |
| **E-mail por cliente** | Cada cliente é inscrito no tópico SNS no cadastro, com filtro por `userId`. Ninguém recebe o pedido dos outros. |
| **DLQ + alarme** | Uma mensagem com defeito para depois de 3 tentativas, em vez de ser repetida por dias, e o alarme me avisa por e-mail. |
| **Fotos pelo CloudFront** (`products/*`, OAC) | O bucket de imagens continua privado, e as fotos ganham HTTPS e cache. |
| **Limites no upload** | O POST pré-assinado aceita só imagens de até 2 MB, e o S3 recusa o resto. |
| **Throttling na API (10 req/s), CORS e categorias fixas** | O throttling limita o custo de uma API cobrada por requisição; o CORS permite o desenvolvimento local; categorias fixas deixam o filtro confiável. |
| **`autoDeleteObjects` nos buckets** | Permite que o `cdk destroy` apague buckets com arquivos, essencial num projeto de implantar, testar e destruir. |
| **API do container na Fase 6** | O guia não diz o que o container roda. Uma API pequena em Node.js lendo produtos do PostgreSQL mostra rede, container e banco funcionando juntos. |
| **Diagramas de arquitetura** | Fonte em [`docs/images/architecture.drawio`](docs/images/architecture.drawio). |

## Custo e segurança

- **Free tier desde o projeto:** Lambda, DynamoDB **provisionado** em 5/5 na tabela e em cada GSI (15 das 25 RCU/WCU grátis), SQS, SNS, Cognito e CloudFront. Sem NAT Gateway e sem servidor ligado o tempo todo.
- **Proteção desde o primeiro dia:** a stack `BillingGuard` (budgets de US$ 1 e 5 + alarme `EstimatedCharges`) foi a primeira coisa implantada. Depois dos testes, tudo foi destruído.
- **Itens pagos desligados:** o código do domínio no Route 53 só roda com `-c domain=...`, que nunca é usado. A Fase 6 (RDS, Fargate, Secrets Manager) ficou no ar por poucas horas e foi destruída no mesmo dia.
- **Least privilege:** cada Lambda tem a própria role, só com as ações de DynamoDB/S3/SQS/SNS que usa. A role de execução do ECS só baixa a própria imagem, lê o próprio segredo e grava os próprios logs.
- **Nada público sem necessidade:** os dois buckets são privados, atrás do CloudFront com OAC; o vendedor envia a foto com um POST pré-assinado de curta duração e nunca recebe credenciais; o banco não tem IP público e só aceita o security group do container.
- **Autorização em duas camadas:** o authorizer do API Gateway valida o token, e cada Lambda confere o grupo do usuário (`403` para o perfil errado).
- **Nenhum segredo no repositório:** e-mails e IDs de conta entram como contexto do CDK (`-c alertEmail=...`), e a senha do banco é gerada pelo RDS e lida pelo ECS no Secrets Manager.

## O que eu faria diferente em produção

- **Listagem do catálogo:** a visão "todos os produtos" usa um `Scan` paginado, que serve para a demo. Em produção, seria um GSI próprio.
- **Consistência pedido → fila:** se o envio ao SQS falhar depois da transação, o pedido fica `PENDING`. DynamoDB Streams ou o padrão *outbox* resolveriam.
- **E-mails:** SES no lugar do SNS, para o cliente não precisar confirmar inscrição.
- **Pagamento real:** por exemplo, Stripe em modo de teste com webhook. Só a Lambda de pagamento mudaria, porque a fila já a isola.
- **Fase 6:** Application Load Balancer com HTTPS e tasks em subnets privadas, em vez de IP público na porta 8080.
- **Testes automatizados e CI/CD:** ficaram de fora de propósito, para manter o foco do estudo. Seriam o próximo passo.

## Tecnologias e estrutura

**AWS:** CDK (TypeScript), Lambda (Node.js 22), API Gateway HTTP API, DynamoDB, S3, CloudFront, Cognito, SQS, SNS, CloudWatch, AWS Budgets, IAM · **Fase 6:** Terraform, VPC, ECS Fargate, ECR, RDS PostgreSQL, Secrets Manager · **Frontend:** React, Vite, AWS Amplify · **Container:** Node.js, Docker.

```
bin/            ponto de entrada do CDK: stacks BillingGuard e ServerlessMarketplace
lib/            stacks e constructs (auth, frontend, database, images, api, queue, payment, notifications, monitoring, domain)
lambda/         uma pasta por Lambda + utilitários compartilhados
frontend/       app React (vitrine, formulário do vendedor, carrinho, meus pedidos)
terraform/      Fase 6: rede, banco e container (ECS)
container/      Fase 6: API em Node.js rodada pelo ECS
docs/guide/     o guia de estudos, o registro do progresso e o glossário (em português)
docs/images/    diagramas e mídias
```

## Como rodar

> ⚠️ Isto cria recursos reais na sua conta AWS. A maioria está no free tier, mas confira a sua conta e **destrua tudo no fim**.

Requisitos: Node.js 22, AWS CLI com um perfil configurado e AWS CDK (`npx cdk`).

```bash
npm ci
npx cdk synth                                    # gera o CloudFormation, sem conta
npx cdk bootstrap                                # uma vez por conta/região
npx cdk deploy BillingGuard -c alertEmail=voce@exemplo.com
npx cdk deploy ServerlessMarketplace -c alertEmail=voce@exemplo.com
```

Depois, publique o site com os outputs da stack:

```bash
cp frontend/.env.example frontend/.env           # preencha UserPoolId e UserPoolClientId
cd frontend && npm ci && npm run build
aws s3 sync dist s3://<SiteBucketName> --delete  # abra o <SiteUrl>
```

Para limpar:

```bash
npx cdk destroy ServerlessMarketplace -c alertEmail=voce@exemplo.com
# apague também os log groups retidos /aws/lambda/ServerlessMarketplace*
```

Fase 6 (cobrada por hora): veja [`terraform/`](terraform/) e rode `terraform destroy` logo depois da demo.

## Créditos e licença

- Guia de estudos disponibilizado pelo **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. O guia pertence ao clube e não é coberto pela licença deste repositório.
- Código sob a [licença MIT](LICENSE).
