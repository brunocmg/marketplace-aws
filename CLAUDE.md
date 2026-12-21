# Serverless Marketplace (projeto de estudo)

Marketplace serverless na AWS (cadastro de cliente e vendedor, catálogo, carrinho, pedidos, pagamento assíncrono simulado e monitoramento), escrito com **AWS CDK em TypeScript**. É um projeto de um clube de estudos: o objetivo principal é o usuário **aprender**, não terminar rápido. No fim ele vira portfólio, com custo zero.

## Onde está cada coisa

| Arquivo | Para que serve |
|---|---|
| `docs/guide/guia-oficial.pdf` | **Fonte da verdade.** Guia do AWS SBG UNIFACS, Fases 0 a 6 (só as 2 primeiras páginas vão para o Git). Tradução: `official-guide.pdf`. A cópia completa, com o código detalhado da Fase 1, fica só local: `guia-oficial-completo.pdf` (no `.gitignore`). |
| `docs/guide/README.md` | Mapa de cada item do guia para o código, **progresso** e **"Onde paramos"**. Leia antes de qualquer etapa. |
| `docs/guide/GLOSSARY.md` | Conceitos explicados de forma simples e a tabela de nomes guia (PT) → código (EN). |
| `docs/images/` | Mídias usadas no README (diagramas, GIF `order-flow.gif` e 6 prints). O arquivo completo de prints e vídeos fica fora do repositório, na pasta de mídias do usuário. |
| `notes/CONTEXTO-PARA-CLAUDE.md` | Resumo do projeto inteiro para um Claude sem histórico. |
| `notes/ENTENDA-O-PROJETO.md` | Explicação do projeto para o usuário (analogias e perguntas de entrevista). |
| `README.md` / `README.pt-BR.md` | README do portfólio, em inglês e em português (arquivos separados, com link de um para o outro). |

**Só locais (no `.gitignore` desde 20/12/2026):** este `CLAUDE.md`, `docs/guide/README.md`, `docs/guide/GLOSSARY.md` e `notes/`. No Git ficam o código, os dois READMEs, os PDFs do guia (2 páginas + tradução) e `docs/images/`. Mesmo assim, nada de e-mail, ID de conta ou credenciais em nenhum arquivo. O código tem licença MIT (`LICENSE`), que não cobre o guia do clube.

## Como trabalhar com o usuário

O usuário pediu este ciclo, **uma etapa por vez**:

1. Diga **o que é a etapa** e dê uma breve descrição. **Não implemente nada ainda.**
2. O usuário faz perguntas até entender e descreve a etapa com as próprias palavras.
3. Confirme o resumo dele, corrigindo com gentileza o que estiver errado ou faltando.
4. Só então implemente e explique o que foi feito, em linguagem simples.
5. Diga que é hora de commitar e entregue **só a mensagem**.

Regras de comunicação e commits:
- Explicações em **português**, curtas, com analogias quando ajudar. Não despeje tudo de uma vez.
- **Nunca rode `git commit`.** O usuário faz todos os commits. Entregue a mensagem no formato **Conventional Commits, em inglês** (ex.: `feat(auth): ...`), sem linhas `Co-Authored-By`.

## Manter o registro atualizado

O usuário **reinicia o chat ao fim de cada fase**, então o registro precisa estar sempre em dia.

**Ao fim de cada etapa** (junto com a mensagem de commit):
- `docs/guide/README.md`: marcar o item como ✅ e atualizar **"Onde paramos"** (o que foi feito e qual é a próxima etapa). Assim, mesmo se o chat cair no meio da fase, nada se perde.

**Ao fim de cada fase** (fechamento completo, antes de o usuário reiniciar o chat):
1. `docs/guide/README.md`: conferir a fase inteira e o "Onde paramos" apontando para a primeira etapa da próxima fase.
2. `docs/guide/GLOSSARY.md`: acrescentar os conceitos novos da fase, em linguagem simples, e os nomes novos (guia → código).
3. `CLAUDE.md`: atualizar a **Estrutura do código** (arquivos novos) e qualquer regra ou decisão nova.
4. Avisar o usuário que a fase está fechada, entregar a mensagem de commit (`docs: ...`) e sugerir abrir um chat novo.

## Regras do projeto

- **Seguir o guia oficial 100%.** O que foi feito diferente é refeito.
- **Código sem comentários** (decisão de 20/12/2026, antes da publicação): não acrescente comentários em código; as explicações ficam nos READMEs e em `notes/`. Exceção: `.gitignore`, `.npmignore` e `frontend/.env.example`.
- **Código em inglês**: identificadores, nomes de recursos, mensagens de erro, textos de tela. A estrutura e a ordem seguem o guia. Nomes: ver `GLOSSARY.md` (grupos `customer`/`seller`, status `PENDING`/`APPROVED`).
- **Nada além do guia, a não ser duas correções** que fazem o cadastro funcionar:
  1. `userPool.addTrigger(POST_CONFIRMATION, ...)`: o guia esquece de ligar a Lambda ao Cognito;
  2. a Lambda lê `custom:role`: o guia cria `role` mas lê `custom:perfil`, que não existe.
  Acréscimos aprovados pelo usuário: `autoDeleteObjects` nos buckets do site e de imagens, para o `cdk destroy` funcionar com arquivos dentro; no bucket de imagens, CORS só para `POST` e POST pré-assinado com limite de 2 MB e só imagens; na API, CORS, throttling (10 req/s), `imageKey` gravado no produto e categorias fixas; fotos entregues pelo CloudFront do site (`products/*` → bucket de imagens, com OAC); carrinho na tabela com as rotas `GET /cart`, `PUT /cart/{productId}` e `DELETE /cart/{productId}` (até 20 produtos, 10 unidades de cada); a fila SQS criada já na 3.2; DLQ da fila de pedidos (3 tentativas, 14 dias); e-mail de pedido aprovado por cliente (inscrição SNS na pós-confirmação, com filtro por `userId`); "My orders" (`GET /orders` + tela); "Sign in to buy" para visitantes; alarme "mensagem na DLQ" com e-mail (tópico SNS próprio, endereço por `-c alertEmail=...`); diagrama de arquitetura (só documentação, para README, portfólio e LinkedIn).
  Partes opcionais do guia feitas por escolha do usuário (não são acréscimos): CloudFront na frente da API (`api/*`, stage `api`).
  O usuário quer que você **recomende** acréscimos que valham a pena para o portfólio (com o motivo), mas sempre perguntando antes. Todo acréscimo aprovado vai para a tabela "Decisões" do roteiro: ela alimenta a seção de adições do README do portfólio (guia original primeiro, depois as adições; em inglês e depois em português).
  Sem testes automatizados, sem retenção de log customizada, sem tags. Antes de acrescentar algo que o guia não pede, **pergunte**.
- **Custo mínimo.** A conta AWS é do usuário e **não tem créditos**.
  - **Rodada final concluída (18 a 20/12/2026):** tudo foi implantado, testado e destruído; só a `BillingGuard` (grátis) e o bootstrap (`CDKToolkit`) continuam na conta. **Nenhum novo deploy**, a não ser que o usuário peça para refazer mídias.
  - Na rodada final, a ordem é: usuário IAM (Fase 0.1) → deploy da `BillingGuard` → demais stacks → testes → `cdk destroy`.
  - Depois de publicado no portfólio, o projeto fica **com custo zero** (tudo destruído).
  - **Sem domínio próprio:** o código do Route 53 (Fase 5.2) fica pronto e desligado pela flag `-c domain=...`, que nunca é usada, nem nos testes. Com ela, a stack principal vai para `us-east-1` (exigência do certificado do CloudFront). O site usa `xxxx.cloudfront.net`.
  - **Fase 6** (Terraform ECS/RDS): código pronto (fechada em 12/12/2026), nunca aplicado por padrão. **Já aplicada, testada e destruída em 18/12/2026** (feita antes do marketplace enquanto o suporte verificava a conta); só reaplicar se o usuário pedir para refazer mídias. O usuário vai testar por poucas horas no fim e destruir. Sem load balancer e sem NAT: acesso pelo IP público da task, porta 8080. O guia não diz o que o container roda: por escolha do usuário, é a API de `container/`.
  - Prefira recursos do free tier permanente (Lambda, DynamoDB provisionado ≤ 25 RCU/WCU, Cognito, SQS, SNS, CloudFront). Nada de NAT Gateway, RDS ligado, Secrets Manager ou KMS com chave própria fora da Fase 6.
- **Mídias:** o usuário manda cada print (e prints dos momentos-chave dos vídeos) para conferir antes de guardar: privacidade (ID da conta no canto do console, na URL e em ARNs; URL do ECR; e-mails pessoais; tokens), conteúdo e legibilidade. Prints mandados no chat podem conter o ID da conta: nunca repetir o número.
- **Nunca coloque no repositório** e-mail, ID de conta, chaves ou credenciais. O e-mail de alerta entra por contexto: `-c alertEmail=...` (usado pelas duas stacks: budgets/cobrança e alarme da DLQ).

## Estrutura do código

```
bin/serverless-marketplace.ts       ponto de entrada: cria as stacks BillingGuard e ServerlessMarketplace; lê os contextos alertEmail e domain (com domain, stack em us-east-1)
lib/billing-guard-stack.ts          Fase 0.3: budgets de US$ 1 e 5 + alarme EstimatedCharges (us-east-1)
lib/serverless-marketplace-stack.ts stack principal: junta os constructs e expõe os outputs (NameServers só com domain)
lib/constructs/auth.ts              Fase 1.1: User Pool, App Client, grupos, Lambda de pós-confirmação, política IAM (+ sns:Subscribe na 4.3)
lib/constructs/frontend.ts          Fase 1.2: bucket S3 privado + CloudFront com OAC (autoDeleteObjects); aceita domínio e certificado (Fase 5.2)
lib/constructs/domain.ts            Fase 5.2, desligada: hosted zone, certificado ACM (DNS) e alias A/AAAA para o CloudFront; só com -c domain=...
lib/constructs/monitoring.ts        Fase 5.3: dashboard marketplace (Lambda, DynamoDB, SQS) + alarme da DLQ com e-mail (tópico Marketplace alerts, se houver alertEmail)
lib/constructs/database.ts          Fases 2.1 e 3.1: tabela Marketplace (PK/SK, 5/5) + GSIs CategoryIndex e StatusIndex (status + createdAt), 5/5 cada = 15/15
lib/constructs/images.ts            Fase 2.2: bucket de fotos privado, Lambda ImageUpload e o caminho products/* no CloudFront
lib/constructs/api.ts               Fases 2.3, 3.2 e 5.1: HTTP API (stage api) com Cognito Authorizer, throttling, CORS, as Lambdas de produtos, carrinho e pedidos, e o behavior api/* no CloudFront do site
lib/constructs/queue.ts             Fase 3.2 (item 4.1 do guia): fila SQS marketplace-orders (OrdersQueue, visibility timeout 60 s) + DLQ marketplace-orders-dlq (Fase 4.1)
lib/constructs/payment.ts           Fase 4.2: Lambda ProcessPayment ligada à fila (event source mapping, 1 mensagem por vez)
lib/constructs/notifications.ts     Fase 4.3: tópico SNS marketplace-order-approved
lambda/post-confirmation/index.ts   coloca o usuário no grupo customer ou seller; inscreve clientes no tópico com filtro por userId
lambda/shared/                      utilitários das Lambdas da API: http.ts (respostas, grupos), products.ts (chaves, categorias) e orders.ts (chaves USER#/CART#/ORDER#, limites)
lambda/list-products/index.ts       GET /products (pública): filtros category/sellerId, Scan paginado sem filtro
lambda/create-product/index.ts      POST /products (seller): valida e grava em SELLER#<sub> / PRODUCT#<uuid>
lambda/image-upload/index.ts        POST /products/{productId}/image (seller): grava o imageKey e gera o POST pré-assinado
lambda/get-cart/index.ts            GET /cart (customer): itens em USER#<sub> / CART#<productId> + total estimado
lambda/set-cart-item/index.ts       PUT /cart/{productId} (customer): confere o produto e define a quantidade
lambda/remove-cart-item/index.ts    DELETE /cart/{productId} (customer)
lambda/create-order/index.ts        POST /orders (customer): preço atual (BatchGet), transação pedido PENDING + carrinho vazio, mensagem na fila
lambda/list-orders/index.ts         GET /orders (customer, além do guia): pedidos do usuário, mais novos primeiro
lambda/process-payment/index.ts     consumidor da fila: pagamento simulado (3 s), PENDING → APPROVED (idempotente) e aviso no SNS
README.md / README.pt-BR.md         README do portfólio (EN / PT): GIF, diagrama, mídias, "How it was tested", guia → código, adições, como rodar (inclui a Fase 6)
notes/                              documentos locais: contexto para o Claude e explicação para o usuário
frontend/                           Fase 1.3: app React (Vite) com Amplify; tsconfig próprio, excluído do tsconfig da raiz
frontend/src/App.tsx                cabeçalho ("Sell" para seller; "Cart" e "My orders" para customer), navegação e telas de cadastro, confirmação e login (grupo e sub lidos do ID token)
frontend/src/Showcase.tsx           Fase 2.4: vitrine aberta a todos (filtros, "Load more", detalhe com "Add to cart" / "Sign in to buy")
frontend/src/SellerForm.tsx         Fase 2.4: formulário do vendedor (cria o produto e envia a foto)
frontend/src/Cart.tsx               Fase 3.3: checkout (quantidade, remover, total estimado, "Place order" e comprovante PENDING)
frontend/src/Orders.tsx             "My orders" (além do guia): pedidos com status e "Refresh"
frontend/src/api.ts                 cliente da API em <VITE_SITE_URL>/api (access token no Authorization, upload em 3 passos, URL das fotos, carrinho e pedidos)
frontend/src/amplify.ts             configura o Amplify com VITE_USER_POOL_ID e VITE_USER_POOL_CLIENT_ID
frontend/.env.example               modelo do frontend/.env (fora do Git): IDs do Cognito e VITE_SITE_URL (vazia no site publicado, SiteUrl no npm run dev)
terraform/                          Fase 6 (bônus): segundo ambiente em Terraform, estado local fora do Git (.terraform/, *.tfstate, *.tfvars no .gitignore); nunca aplicado por padrão
terraform/versions.tf               provider AWS ~> 6.0, sem região fixa (vem do perfil da CLI); .terraform.lock.hcl vai para o Git
terraform/network.tf                6.1: VPC 10.0.0.0/16, 2 subnets públicas em 2 AZs, Internet Gateway (sem NAT) e tabela de rotas
terraform/database.tf               6.2: RDS PostgreSQL 17 db.t4g.micro Single-AZ, privado, senha gerada pelo RDS no Secrets Manager, sem backups nem snapshot final
terraform/container.tf              6.3b: ECR, cluster, task definition Fargate (0,25 vCPU/512 MB, x86_64, DB_PASSWORD do segredo), service com IP público, role de execução, security groups (8080 aberta; banco só do container) e log group
terraform/outputs.tf                IDs da rede, db_endpoint, db_secret_arn, URL do ECR, nomes do cluster e do service
container/                          6.3a: API do ECS (Node 22 + TypeScript, node:http + pg); tsconfig próprio, excluído do tsconfig da raiz
container/src/index.ts              GET /health (versão do PostgreSQL) e GET /products; cria a tabela products com 5 exemplos; 503 sem o banco; TLS com rds-ca.pem (DB_SSL=false só local)
container/Dockerfile                dois estágios, usuário node, pacote de certificados do RDS na imagem
```

## Comandos

```bash
npx tsc                                   # confere os tipos
npx cdk synth                             # gera o CloudFormation, sem conta AWS
npx cdk synth -c alertEmail=x@exemplo.com # idem, criando também os budgets e o e-mail do alarme da DLQ
npx cdk synth -c domain=example.com       # confere o código do domínio próprio (Fase 5.2), que nunca é implantado
cd frontend && npm run build              # confere tipos e gera o site em frontend/dist
cd frontend && npm run dev                # roda o site localmente (login e API reais só após o deploy)
cd terraform && terraform init && terraform fmt -check && terraform validate   # Fase 6, sem conta
cd container && npx tsc --noEmit          # tipos da API do container
docker build -t marketplace-container:local container   # imagem; teste com postgres:17-alpine no docs/guide/README.md
```

- **Rodada final (concluída em 20/12):** o usuário roda os comandos que mudam a conta no Git Bash, com `export AWS_PROFILE=marketplace` e `export MSYS_NO_PATHCONV=1`. Claude pode fazer só leituras pela CLI (`--profile marketplace`) para conferir o estado, sem mostrar o ID da conta (mascarar 12 dígitos com `sed`). Pendências (mídias, README, textos, Parte G): "Onde paramos" em `docs/guide/README.md`.
- **Não rode `cdk deploy`, `terraform plan`, `apply` nem `destroy`.** Só se o usuário pedir para refazer alguma mídia, e sempre destruindo no mesmo dia.
- Não há testes automatizados (decisão do usuário): o Jest foi removido em 20/12 e não existe `npm test`.
