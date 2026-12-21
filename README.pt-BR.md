# Serverless Marketplace na AWS

[English](README.md) · **Português**

![AWS CDK](https://img.shields.io/badge/AWS%20CDK-TypeScript-232F3E?logo=amazonwebservices) ![Terraform](https://img.shields.io/badge/Terraform-ECS%20%2B%20RDS-7B42BC?logo=terraform) ![React](https://img.shields.io/badge/React-Vite%20%2B%20Amplify-61DAFB?logo=react) ![License: MIT](https://img.shields.io/badge/License-MIT-green)

Um marketplace completo, **100% serverless na AWS**, escrito como código com o **AWS CDK em TypeScript**. Clientes e vendedores se cadastram, vendedores publicam produtos com foto, e clientes montam o carrinho e fazem pedidos. O pagamento é **processado de forma assíncrona** por uma fila, e o cliente recebe um e-mail quando o pedido é aprovado.

O projeto seguiu o guia de estudos do **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. Tudo foi pensado para ficar no **free tier da AWS**: a infraestrutura foi implantada, testada e gravada, e depois destruída. Hoje o projeto custa **zero**.

![Um pedido vai de PENDING para APPROVED em "My orders"](docs/images/order-flow.gif)

*O pedido feito no carrinho aparece como `PENDING` e vira `APPROVED` depois que o pagamento roda em segundo plano.*

![Arquitetura serverless](docs/images/architecture.png)

## Sumário

- [O que ele faz](#o-que-ele-faz)
- [Como um pedido percorre o sistema](#como-um-pedido-percorre-o-sistema)
- [Como foi testado](#como-foi-testado)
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

![Vitrine com 12 produtos em 6 categorias](docs/images/showcase.png)

## Como um pedido percorre o sistema

1. O cliente clica em **Place order**. A requisição passa pelo CloudFront (`/api/*`) e chega à HTTP API, que confere o token do Cognito.
2. A Lambda `CreateOrder` lê o **preço atual** de cada produto, grava o pedido como `PENDING` e esvazia o carrinho numa **única transação** do DynamoDB (tudo ou nada).
3. Ela manda a mensagem "pedido criado" para o **SQS** e responde na hora: o cliente não espera o pagamento.
4. A fila dispara a `ProcessPayment` (event source mapping, uma mensagem por vez), que simula o pagamento.
5. O pedido vira `APPROVED` no DynamoDB, de forma idempotente: uma nova tentativa nunca aprova duas vezes.
6. Uma mensagem vai para o **SNS**, que manda o e-mail só para aquele cliente (filtro de inscrição por `userId`).

Se uma mensagem falhar 3 vezes, ela vai para a **DLQ**, e um alarme do CloudWatch manda um e-mail.

<img src="docs/images/order-email.png" alt="E-mail: Your order was approved!" width="500">

Produtos, carrinhos e pedidos ficam numa **única tabela do DynamoDB** (single-table design): o prefixo da chave diz o que cada item é.

![Tabela única do DynamoDB com itens SELLER#/PRODUCT# e USER#/ORDER#](docs/images/dynamodb-single-table.png)

O painel `marketplace` durante os testes. O gráfico em vermelho é o alarme da DLQ disparado de propósito (veja abaixo).

![Painel do CloudWatch: Lambda, DynamoDB, SQS e o alarme da DLQ](docs/images/dashboard.png)

## Como foi testado

Tudo foi implantado numa conta AWS real e testado à mão, cenário por cenário, antes de ser destruído. Alguns resultados que valem citar:

- **Limite de upload garantido pelo próprio S3:** uma foto de mais de 2 MB enviada direto ao S3, sem passar pelo site, foi recusada pela política assinada (`EntityTooLarge`).
- **Quem define o preço é o servidor:** um pedido feito direto pela API, sem o site, usou o preço gravado no DynamoDB, nunca um preço vindo do cliente.
- **Caminho de falha:** uma mensagem que falhava sempre foi tentada 3 vezes, com 1 minuto de intervalo (*visibility timeout*), foi para a DLQ, disparou o alarme e mandou o e-mail.
- **Fila como amortecedor:** com o gatilho do pagamento desligado, o pedido ficou `PENDING` com a mensagem esperando na fila; ao religar, foi aprovado.
- **Privacidade dos e-mails:** com dois clientes, cada um recebeu só o próprio pedido (filtro do SNS por `userId`).
- **Least privilege:** sem a política IAM, a Lambda de pós-confirmação recebeu `AccessDeniedException`; com a política de volta, o novo usuário entrou no grupo `seller`.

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

<img src="docs/images/phase6-health.png" alt="curl /health respondendo PostgreSQL 17.9" width="500">

*O container no Fargate respondendo `/health` com a versão do PostgreSQL do RDS e, depois, listando produtos do banco.*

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

  ![AWS Budgets: budgets de US$ 1 e 5, US$ 0,00 usados](docs/images/budgets.png)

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
docs/guide/     o guia de estudos (original em português + tradução em inglês)
docs/images/    diagramas (fonte no draw.io) e mídias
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

Fase 6 (RDS e Fargate são **cobrados por hora**, então destrua logo depois da demo). Requer Terraform e Docker:

```bash
cd terraform
terraform init
terraform apply -target=aws_ecr_repository.app   # 1) primeiro o repositório da imagem: o service precisa dela
REPO=$(terraform output -raw ecr_repository_url)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker build --platform linux/amd64 -t "$REPO:latest" ../container
docker push "$REPO:latest"
terraform apply                                    # 2) o resto; o RDS leva de 5 a 10 minutos
# IP público do container (muda a cada nova task)
TASK=$(aws ecs list-tasks --cluster marketplace --service-name marketplace-app --query 'taskArns[0]' --output text)
ENI=$(aws ecs describe-tasks --cluster marketplace --tasks "$TASK" --query "tasks[0].attachments[0].details[?name=='networkInterfaceId'].value" --output text)
IP=$(aws ec2 describe-network-interfaces --network-interface-ids "$ENI" --query 'NetworkInterfaces[0].Association.PublicIp' --output text)
curl "http://$IP:8080/health"
terraform destroy                                  # 3) logo depois da demo
```

## Créditos e licença

- Guia de estudos disponibilizado pelo **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. O guia pertence ao clube e não é coberto pela licença deste repositório.
- Código sob a [licença MIT](LICENSE).
