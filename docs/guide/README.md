# Roteiro do Serverless Marketplace (seguindo o guia oficial)

A fonte da verdade é o [guia oficial](guia-oficial.pdf), disponibilizado pelo **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. No Git ficam só as 2 primeiras páginas (a visão geral das Fases 0 a 6), com a [tradução em inglês](official-guide.pdf); a cópia completa, com o código detalhado da Fase 1, fica só na máquina do usuário (`guia-oficial-completo.pdf`, no `.gitignore`). Este arquivo registra **como** cada item do guia vira código aqui, o que já foi feito e as decisões tomadas.

> **Arquivo só local** (fora do Git desde 20/12/2026), assim como o glossário e o `CLAUDE.md`. O repositório público tem só o código, os READMEs (EN/PT), os PDFs do guia e `docs/images/`.

## Onde paramos (20/12/2026)

- **Rodada final concluída (18 a 20/12/2026). Nada da aplicação está no ar.**
  - **Feito:** preparação (AWS CLI, região `us-east-1`, catálogo e fotos na pasta de mídias do usuário, OBS, perfis do Chrome) · **0.1** (MFA no root, IAM com acesso ao Billing, usuário `marketplace-dev` com MFA, perfil `marketplace` da CLI) · `cdk bootstrap` · **0.3** `BillingGuard` no ar (fica: é grátis) · **Fase 6** aplicada, testada e destruída (18/12) · suporte da AWS verificou a conta para o CloudFront (19/12) · **B4 a B6, Partes C, D e E** (20/12): deploy da `ServerlessMarketplace`, Passos F/G (`AccessDeniedException` sem a política → política devolvida → usuário no grupo `seller`), site publicado, catálogo de 12 produtos por `+seller1` e `+seller2`, testes T02 a T39 todos ok, `cdk destroy` e os 11 log groups retidos apagados. Conferido pela CLI: sobram só `BillingGuard` e `CDKToolkit`.
  - **Resultados que valem citar (README, entrevistas):** T18, o S3 recusou a foto de mais de 2 MB pela regra assinada, sem passar pelo site (`EntityTooLarge`; o site também avisa antes); T26, um pedido feito só pela API usou o preço do servidor; DLQ com 3 tentativas a 1 min de intervalo (*visibility timeout*), alarme `In alarm` e e-mail; filtro do SNS por `userId` conferido com 2 clientes; V04, gatilho desligado → pedido `PENDING` com 1 mensagem na fila → religado → `APPROVED`.
  - **Mídias (ficam fora do repositório):** F01 vitrine sem login · F02 detalhe com "Sign in to buy" · F04 carrinho · F05 comprovante `PENDING` · F06 My orders `APPROVED` · F07 e-mail de pedido aprovado · F08 grupos e usuários do Cognito · F09 DynamoDB single-table (17 itens) · F10 rotas da API · F11 behaviors do CloudFront · F12 filas SQS (DLQ com 2) · F13 Lambda com gatilho SQS · F14 logs das 3 tentativas · F15 dashboard · F16 alarmes · F17 Network sem `OPTIONS` · F18 budgets · F20 ECS · F21 `curl /health` da Fase 6 · F22 RDS · F23 logs do container · F24 custo (pendente) · F25/F25b `AccessDenied` e `["seller"]` · F30a/F30b My orders `PENDING`/`APPROVED` do V04 · V01 visitante · V02 vendedor · V03 ⭐ pedido → `APPROVED` → e-mail · V04 fila parada · V05 Fase 6.
  - **Pendências, em ordem:**
    1. ✅ **Mídias editadas** e o GIF `docs/images/order-flow.gif` (20/12).
    2. ✅ **Repositório pronto para exibição** (20/12): README separado em `README.md` (EN) e `README.pt-BR.md` (PT), com 7 mídias e a seção "How it was tested"; passos da Fase 6 no README; `CLAUDE.md`, este roteiro e o glossário saíram do Git (ficam só locais, no `.gitignore`); Jest removido (`jest.config.js`, script `test` e dependências); comentários do código removidos; pacote renomeado para `serverless-marketplace`. Documentos locais em `notes/`: `CONTEXTO-PARA-CLAUDE.md` e `ENTENDA-O-PROJETO.md`.
    3. **GitHub "About"** (o usuário aplica no site): *Serverless marketplace on AWS built with CDK (TypeScript): Cognito, API Gateway, Lambda, DynamoDB single-table, SQS/SNS async orders, CloudFront. Bonus: ECS Fargate + RDS with Terraform.*; website vazio; topics `aws serverless aws-cdk typescript aws-lambda dynamodb api-gateway cognito sqs sns cloudfront s3 terraform ecs-fargate rds react infrastructure-as-code portfolio`.
    4. **Textos:** projeto do LinkedIn (**inglês**: nome, descrição, até 5 competências), descrição do portfólio (**português**, curta: o que é + destaque + "Projeto de portfólio"). Post do LinkedIn (**português**, grupo da AWS, desafio do squad prático) entregue no chat em 20/12 como **carrossel de 5 imagens**: diagrama, F01, F05+F06 lado a lado, F07 e F15. Currículo ✅.
    5. **Parte G:** F24 (custo no Billing a partir de 21/12, cortar o canto); limpar o bootstrap só com as mídias fechadas (esvaziar e apagar o bucket `cdk-hnb659fds-assets-...`, apagar o ECR `cdk-hnb659fds-container-assets-...` e a stack `CDKToolkit`); depois desativar a access key do `marketplace-dev`. No console, usar o `marketplace-dev`, não o root.
    6. ✅ **Limpeza de `docs/`:** resolvida tirando o roteiro e o glossário do Git (20/12). Falta só o fechamento do projeto.
  - **Retomar a CLI:** Git Bash (`& "C:\Program Files\Git\bin\bash.exe" --login -i`), `cd ~/Workspace/eng-software/marketplace-aws`, `export AWS_PROFILE=marketplace`, `export MSYS_NO_PATHCONV=1`. Comece cada bloco colado com `echo ok` (linha de sacrifício contra o caractere invisível `\302\203` do copiar e colar).
  - Gmail da demo: **não** é o e-mail root da conta, pode aparecer nas mídias.
- **Todo o código do guia está pronto (Fases 0 a 6).**
- **Fase 6 fechada** (12/12), bônus opcional: um segundo ambiente em **Terraform** (pasta `terraform/`, estado próprio) com ECS/Fargate em subnet pública (sem NAT) e RDS Single-AZ. Pela decisão "Itens pagos", o código fica pronto e **nunca é aplicado por padrão**; o usuário testa por poucas horas no fim e roda `terraform destroy`. Dividida em 6.1 rede → 6.2 banco → 6.3a API do container → 6.3b ECS → 6.4 demo e destroy (rodada final).
  - **6.1** (12/12): rede em `terraform/network.tf`: VPC `10.0.0.0/16`, 2 subnets públicas (`10.0.1.0/24` e `10.0.2.0/24`, em 2 zonas, porque o RDS exige), Internet Gateway (grátis, no lugar do NAT) e tabela de rotas `0.0.0.0/0` → gateway. Provider AWS `~> 6.0` sem região fixa (vem do perfil da CLI, como no CDK). Estado local, fora do Git (`.gitignore`); o `.terraform.lock.hcl` vai para o Git. Validado com `terraform init`, `fmt -check` e `validate`. Custo da etapa: zero.
  - **6.2** (12/12): banco em `terraform/database.tf`: RDS **PostgreSQL 17** `db.t4g.micro`, Single-AZ, 20 GB gp3 criptografado (chave gerenciada pela AWS), banco `marketplace`, usuário `marketplace_admin`. **Senha gerada pelo RDS no Secrets Manager** (escolha do usuário): ninguém digita nem vê a senha. Sem IP público; o *security group* `marketplace-db` nasce sem nenhuma regra de entrada (a 6.3 libera a porta 5432 só para o container). Sem backups automáticos, sem snapshot final e sem proteção contra exclusão, para o `destroy` não deixar nada cobrado. Outputs `db_endpoint` e `db_secret_arn` (só o endereço do segredo). Validado com `fmt -check` e `validate`.
  - **6.3a** (12/12): o container roda uma **API pequena do marketplace** (opção A, escolha do usuário) em `container/`: Node 22 + TypeScript, só com `node:http` e `pg`. `GET /health` responde com a versão do PostgreSQL (prova que o container chega ao banco) e `GET /products` lista a tabela `products`, criada na primeira subida com 5 produtos de exemplo (as mesmas categorias do marketplace). A senha vem de `DB_PASSWORD`, que o ECS vai preencher com o segredo do RDS na 6.3b. TLS obrigatório no RDS, conferido com o pacote de certificados da AWS dentro da imagem (`DB_SSL=false` só para o teste local). `Dockerfile` em dois estágios, rodando como usuário `node`, não root. Com o banco fora do ar, a API responde `503` sem cair; se o banco não responde ao subir, o processo sai com erro e o ECS tenta de novo. Testado localmente com Docker e um `postgres:17-alpine`: `/health`, `/products`, `404`, reinício sem duplicar os produtos e banco fora do ar.
  - **6.3b** (12/12): ECS em `terraform/container.tf`: repositório ECR `marketplace-container` (`force_delete`, para o `destroy` apagar as imagens), log group `/ecs/marketplace-container`, cluster `marketplace`, *task definition* Fargate mínima (0,25 vCPU, 512 MB, x86_64) e *service* `marketplace-app` com 1 cópia, IP público e as subnets da 6.1 (sem NAT e sem load balancer). O ECS lê a chave `password` do segredo do RDS e a entrega como `DB_PASSWORD`. Role de execução `marketplace-container-execution` com *least privilege*: puxar só deste repositório, ler só este segredo e gravar só neste log group (sem *task role*: a API não chama a AWS). *Security group* `marketplace-app` com a porta 8080 aberta, e o banco passa a aceitar a 5432 só desse grupo. Validado com `fmt -check` e `validate`.
- **Fase 5 fechada** (12/12): 5.1 o CloudFront do site também atende a API em `api/*` (parte opcional do guia; *stage* `api`, sem cache, `VITE_SITE_URL` única no frontend), 5.2 `Domain` desligado (só com `-c domain=...`, stack em us-east-1), 5.3 `Monitoring` com o dashboard `marketplace` (7 gráficos, só métricas grátis) e, além do guia, o alarme `marketplace-orders-dlq-not-empty` com e-mail.
- **Fase 4 fechada** (12/12): 4.1 DLQ `marketplace-orders-dlq` (3 tentativas, 14 dias) na fila criada na 3.2, 4.2 `Payment` com a Lambda `ProcessPayment` (*event source mapping*, 1 mensagem por vez, `PENDING` → `APPROVED` idempotente, *visibility timeout* de 60 s), 4.3 `Notifications` com o tópico `marketplace-order-approved` e cada cliente inscrito com filtro por `userId`.
- **Fase 3 fechada** (12/12): 3.1 GSI `StatusIndex` (`status` + `createdAt`; capacidade total 15/15 de 25/25), 3.2 carrinho na tabela (`GET`/`PUT`/`DELETE /cart`), fila `marketplace-orders` e `POST /orders` (preço atual, transação, pedido `PENDING`), 3.3 checkout (`Cart.tsx`) e, além do guia, "My orders" (`GET /orders` + `Orders.tsx`).
- **Fase 2 fechada** (11/12): 2.1 `Database` (tabela `Marketplace` 5/5 + GSI `CategoryIndex` 5/5), 2.2 `Images` (bucket privado + Lambda `ImageUpload` com POST pré-assinado de até 2 MB), 2.3 `Api` (HTTP API com Cognito Authorizer, throttling e CORS: `GET /products`, `POST /products`, `POST /products/{productId}/image`), 2.4 vitrine e formulário do vendedor, com as fotos pelo CloudFront do site.
- **Fase 1 fechada** (09/12): 1.1 Cognito + Lambda de pós-confirmação, 1.2 `Frontend` (S3 privado + CloudFront com OAC), 1.3 app React + Amplify em `frontend/`.
- **Antes disso:** Fase 0.2 (esqueleto CDK) e Fase 0.3 em código (`BillingGuard`).
- **Plano da rodada final** (ordem: 0.1 → bootstrap → `BillingGuard` → demais stacks → testes → `cdk destroy`; Fase 6 por poucas horas): executado em 18 a 20/12, ver o topo desta seção.

## Decisões

| Tema | Decisão |
|---|---|
| Idioma (27/11) | Código, nomes de recursos e comentários **em inglês**. A estrutura, a ordem e os recursos seguem o guia. Ver o [glossário](GLOSSARY.md). |
| `autoDeleteObjects` (09/12) | Acrescentado ao bucket do site, com aprovação do usuário: o S3 não apaga bucket com arquivos, e sem isso o `cdk destroy` falharia. Cria uma Lambda auxiliar (free tier). |
| Bucket de imagens (11/12) | Aprovados pelo usuário além do guia: **CORS** só para `POST` (sem ele o navegador não envia direto ao S3), **`autoDeleteObjects`** (igual ao do site) e **POST pré-assinado com limite de 2 MB e só imagens** (o "upload restrito" do guia). As fotos são exibidas pelo CloudFront (ver "Fotos na vitrine"). |
| Seed (11/12 e 17/12) | O guia não tem seed. Escolha do usuário na rodada final: o catálogo é cadastrado **pelo próprio site**, como vendedor (12 produtos nas 6 categorias, um sem foto), sem script além do guia. O cadastro também serve de teste da 2.4. |
| Região (17/12) | Escolha do usuário: **us-east-1**, a mais barata, a mesma da `BillingGuard` (um único `cdk bootstrap`). |
| Listar tudo (11/12) | **Scan paginado** (20 por página), escolhido pelo usuário: não cria recurso novo e fica dentro do guia. Em produção seria um GSI de catálogo (bom tópico para "o que eu faria diferente" no README do portfólio). Os filtros por vendedor e por categoria usam `Query`. |
| Acréscimos da API (11/12) | Aprovados pelo usuário além do guia: **CORS** (obrigatório para o site chamar a API), **throttling** de 10 req/s (a HTTP API é paga por requisição), **foto ligada ao produto** (`imageKey`) e **categorias fixas** (`electronics`, `fashion`, `home`, `books`, `sports`, `other`). O detalhe do produto usa os dados da lista: continuam só os 3 endpoints do guia. |
| Fotos na vitrine (11/12) | Aprovado pelo usuário além do guia: o CloudFront do site ganhou o caminho `products/*`, que busca no bucket de imagens com OAC. O bucket continua privado, as fotos têm cache e HTTPS e ficam no free tier do CloudFront. |
| Arquivo de variáveis do front (11/12) | `frontend/.env` (fora do Git pelo `.gitignore` da raiz) + `frontend/.env.example` no Git, por preferência do usuário: é o padrão mais reconhecido, e um `.env` commitado pareceria vazamento. O site é estático, então as variáveis são lidas só no `npm run build`, na máquina de quem publica. |
| Ordem do `StatusIndex` (11/12) | Escolha do usuário: sort key `createdAt` (data ISO 8601, que ordenada como texto fica em ordem de tempo). Os pedidos de um status saem do mais antigo para o mais novo, como uma fila. A outra opção era `SK` (`ORDER#<orderId>`), mas o id é aleatório e não daria ordem útil. |
| Carrinho na tabela (11/12) | Escolha do usuário: o carrinho mora na tabela (como a 3.1 modela), com 3 rotas além do guia: `GET /cart`, `PUT /cart/{productId}` e `DELETE /cart/{productId}`. Limites: até 20 produtos diferentes e 10 unidades de cada, para o checkout caber numa transação do DynamoDB. A outra opção (carrinho só no navegador) deixaria os itens `CART#` sem uso. |
| Fila na 3.2 (11/12) | Escolha do usuário: a fila simples nasce na 3.2, porque a Lambda de pedidos já publica nela. A Fase 4 acrescenta a DLQ e o consumidor. Criptografia gerenciada pelo SQS (grátis, sem KMS). |
| Checkout seguro (11/12) | O pedido usa o **preço atual** do produto, nunca o do navegador nem o copiado no carrinho. Pedido gravado e carrinho esvaziado numa **transação** (tudo ou nada); cada linha do carrinho confere a quantidade lida, então clique duplo ou carrinho alterado no meio dá `409`. Limite conhecido: se o envio à fila falhar depois da transação, o pedido fica `PENDING` sem mensagem (em produção: DynamoDB Streams ou o padrão *outbox*, bom tópico para "o que eu faria diferente"). |
| "Sign in to buy" (12/12) | Escolha do usuário: o visitante sem login vê no detalhe do produto um botão que leva ao login. Vendedores não veem botão de compra. |
| "My orders" (12/12) | Aprovado pelo usuário além do guia: `GET /orders` (Lambda `ListOrders`, só `Query` na gaveta do usuário) e a tela `Orders.tsx` com "Refresh". Sem ela, o cliente só saberia do status pelo e-mail da Fase 4; com ela, o processamento assíncrono fica visível (bom para o vídeo do portfólio). Lista sem paginação, ordenada por `createdAt` na Lambda (o `orderId` é aleatório). |
| DLQ (12/12) | Aprovado pelo usuário além do guia: fila `marketplace-orders-dlq`. Depois de **3** recebimentos sem sucesso, o SQS move a mensagem para lá, onde fica por 14 dias (o máximo) para análise. Sem ela, uma mensagem com defeito faria a Lambda de pagamento tentar de novo por até 4 dias. Custo zero (free tier do SQS) e base para um alarme na 5.3. |
| Pagamento simulado (12/12) | Como no guia, não há cobrança: todo pedido é aprovado, depois de uma espera de 3 s para o `PENDING` aparecer em "My orders". Uma mensagem por chamada (`batchSize: 1`): a falha de um pedido não repete os outros. Pagamento real (ex.: Stripe em modo de teste, com chave secreta, webhook e status de recusa) fica como **"próximos passos"** no README do portfólio: a fila já isola o pagamento, então só a Lambda mudaria. |
| E-mail por cliente (12/12) | Escolha do usuário (opção B), além do guia: em vez de um único e-mail inscrito no tópico, **cada cliente** é inscrito no cadastro (pós-confirmação) com uma *filter policy* pelo `userId`, e só recebe os próprios pedidos. O cliente precisa clicar uma vez no e-mail de confirmação da AWS. Uma falha na inscrição só gera log e não quebra o cadastro. Limite conhecido: se a publicação no SNS falhar depois da aprovação, a nova tentativa encontra o pedido já `APPROVED` e o e-mail se perde (no máximo um e-mail, nunca repetido). Em produção: **SES**, sem a confirmação de inscrição (bom tópico para "o que eu faria diferente"). |
| API pelo CloudFront (12/12) | Escolha do usuário: fazer a parte **opcional** da 5.1 (está no guia, não é acréscimo). Site, fotos e API num endereço só (`<SiteUrl>/api/...`), sem cache para a API. Para o caminho bater sem código extra, o *stage* da HTTP API se chama `api` (a outra opção era uma CloudFront Function para tirar o `/api`). O CORS continua, só para o `npm run dev`. Custo zero (free tier do CloudFront); a API segue cobrada por requisição, como antes. |
| Região com domínio (12/12) | Escolha do usuário (opção A) para a 5.2: o CloudFront só aceita certificados de **us-east-1**, então, com `-c domain=...`, a stack principal inteira vai para essa região e o certificado fica nela. Sem a flag, a região continua sendo a do perfil da CLI. A outra opção era uma stack só para o certificado com `crossRegionReferences` (mais uma stack e recursos auxiliares para um código que não vai rodar). A *hosted zone* é criada pelo CDK: quem comprar o domínio fora do Route 53 aponta o registrador para o output `NameServers`; se comprar pelo Route 53, a AWS cria uma zona sozinha, que precisaria ser apagada ou trocada. |
| Dashboard (12/12) | Escolha do usuário: 7 gráficos em 3 linhas (Lambda, DynamoDB, SQS), com as 10 Lambdas como linhas do mesmo gráfico, em vez de um gráfico por Lambda. Só métricas que os serviços já mandam: custo zero (free tier de 3 dashboards de até 50 métricas). A capacidade do DynamoDB é mostrada por segundo, para comparar com o provisionado (5/5); os GSIs têm capacidade própria e ficaram fora do gráfico. |
| Alarme da DLQ (12/12) | Aprovado pelo usuário além do guia: alarme `marketplace-orders-dlq-not-empty`, que dispara com **1** mensagem na DLQ (um pedido travado que ninguém vai processar sozinho). E-mail por um tópico SNS próprio (`Marketplace alerts`), com o endereço vindo de `-c alertEmail=...`, igual ao `BillingGuard`; sem a flag, o alarme só aparece no painel. Usa 2 dos 10 alarmes grátis (com o de cobrança). Limite conhecido: o SQS para de mandar métricas de uma fila parada há 6 horas, e o alarme volta a "OK" mesmo com a mensagem lá; o e-mail já terá sido enviado. |
| Terraform separado (12/12) | O "workspace separado" do guia virou uma **pasta própria** (`terraform/`) com **estado local** próprio, sem misturar com o CDK. Nada de *backend* remoto (bucket S3 de estado): o ambiente vive poucas horas e é destruído. O arquivo de estado pode guardar senhas e IDs da conta, então fica fora do Git, junto com `.terraform/` e `*.tfvars`. Seguindo a regra "sem tags", os recursos não têm a tag `Name` e aparecem sem nome no console. |
| Banco da Fase 6 (12/12) | Escolhas do usuário: **PostgreSQL** (o mais pedido em vagas) e senha **gerada pelo RDS no Secrets Manager** (`manage_master_user_password`), em vez de uma variável do Terraform: ninguém vê a senha, ela não fica no arquivo de estado e o ECS a entrega ao container na 6.3. Custa US$ 0,40 por mês, proporcional às horas (menos de um centavo na demo); a regra do projeto já permite o Secrets Manager na Fase 6. Criptografia do disco com a chave gerenciada pela AWS (grátis, sem KMS próprio). |
| Ordem da Fase 6 (18/12) | Escolha do usuário: a Fase 6 foi feita **antes** do marketplace, enquanto o suporte da AWS verificava a conta para o CloudFront. Mantém o objetivo da regra original ("depois do `cdk destroy`"): só um ambiente pago ligado por vez, destruído no mesmo dia. |
| ECS sem load balancer (12/12) | Como o guia pede ("IP próprio"), o acesso é direto pelo IP público da task, na porta 8080, sem Application Load Balancer (que cobraria por hora) e sem HTTPS. O IP muda a cada nova task, o que não atrapalha uma demo. Em produção: ALB com HTTPS na frente e as tasks em subnets privadas (com NAT ou *VPC endpoints*), bom tópico para "o que eu faria diferente". A imagem é x86_64 (`--platform linux/amd64`), a mesma arquitetura da máquina que a gera. |
| App do container (12/12) | O guia não diz o que o ECS roda. Escolha do usuário (opção A): uma API mínima do próprio marketplace lendo produtos do PostgreSQL, para a demo mostrar **rede + container + banco conversando** (com `nginx`, o banco ficaria sem uso). Sem framework (só `node:http` e `pg`); a tabela e os produtos de exemplo são criados pela própria API ao subir, sem ferramenta de *migrations*. |
| Uma Lambda por função (11/12) | `ListProducts` só lê, `CreateProduct` só grava e `ImageUpload` só atualiza: cada uma tem apenas a ação do DynamoDB de que precisa (least privilege da Fase 0.1). |
| O que vai além do guia (27/11) | **Só duas correções** necessárias para o cadastro funcionar (detalhes abaixo). Sem testes automatizados e sem retenção de log extra. |
| Itens pagos (27/11 e 08/12) | Route 53: código pronto e desligado, **sem domínio** (não será testado). Fase 6: código pronto e desligado, testada por poucas horas no fim e destruída. |
| Conta AWS (09/12) | O projeto todo vai na **conta do próprio usuário, sem créditos**. Todos os deploys ficam para uma **rodada final de testes**; depois, `destroy` e custo zero. |
| Roteiro no Git (11/12) | `docs/guide/` saiu do `.gitignore`: o material de estudo (guia, roteiro e glossário) fica no portfólio. Nada de dados pessoais nesses arquivos. Em 18/12 a pasta virou `docs/guide/` (e o glossário, `GLOSSARY.md`), em inglês como o resto do repositório; as imagens do README ficam em `docs/images/`. |
| Documentos do portfólio (18/12) | Escolhas do usuário: o guia no Git fica só com as **2 primeiras páginas** (`guia-oficial.pdf`) e ganha uma tradução em inglês (`official-guide.pdf`); a cópia completa fica fora do Git. O README cita o **AWS SBG UNIFACS** como quem disponibilizou o guia. A pasta `_antigo/` (roteiro feito antes do guia) saiu: não tinha mais uso e continua no histórico do Git. No fim, `docs/` fica só com os documentos finais (ver o aviso no topo). |
| Licença (18/12) | Recomendação aceita pelo usuário: **MIT** para o código (padrão de portfólio, deixa qualquer um reaproveitar). Não cobre o guia, que é do clube. |
| Diagrama de arquitetura (18/12) | Recomendação aceita pelo usuário, além do guia: um diagrama da arquitetura com ícones oficiais da AWS, usado no README, na capa do portfólio e no post do LinkedIn. Fonte editável `docs/images/architecture.drawio` (abre no draw.io), com 2 páginas: o marketplace serverless, com o fluxo da compra numerado de ① a ⑥, e a Fase 6 (Terraform). PNGs exportados ao lado. Feito sem conta AWS. |
| Divulgação (18/12) | Escolhas do usuário: projeto do LinkedIn **em inglês**; post, currículo e portfólio **em português** (foco em recrutadores do Brasil). O "About" do GitHub fica sem website, porque o site é destruído depois dos testes. |
| Repositório final (20/12) | Escolha do usuário: `CLAUDE.md`, roteiro e glossário são material de trabalho e saem do Git (continuam no disco e no histórico). README em dois arquivos (`README.md` em inglês, `README.pt-BR.md` em português). Jest removido: não há testes automatizados, e um `npm test` falhando pareceria projeto quebrado. Os testes manuais aparecem na seção "How it was tested". Também a pedido do usuário, **todos os comentários do código saíram** (TypeScript, TSX, Terraform, Dockerfile, tsconfigs e CSS); ficaram só os de `.gitignore`, `.npmignore` e `frontend/.env.example`, que são instruções de configuração. |
| Método (09/12) | Etapa a etapa: explicar → o usuário pergunta e resume → implementar → o usuário commita. Ver o `CLAUDE.md` na raiz. |

### As duas correções em relação ao guia
1. **`addTrigger`**: o guia cria a Lambda de pós-confirmação mas nunca a liga ao User Pool. O próprio guia espera ver um `AccessDeniedException` nos logs, o que só acontece se a Lambda for chamada.
2. **`custom:role`**: o Passo D cria o atributo `role`, mas os Passos E e F leem `custom:perfil`, que não existe. Sem a correção, todo mundo cairia no grupo padrão.

## Fases e progresso

Legenda: ✅ feito · ⏳ próximo · ⬜ pendente · 🔒 precisa de conta · 💲 pago

### Fase 0: Fundamentos
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 0.1 | Usuário/role IAM de desenvolvimento (nunca usar root) | Usuário `marketplace-dev` (console com MFA, `AdministratorAccess`), MFA no root, acesso do IAM ao Billing e perfil `marketplace` da AWS CLI (região `us-east-1`) | ✅ (18/12) |
| 0.1 | Roles de execução de cada Lambda com least privilege | Cada Lambda ganha só os `grant*` de que precisa (ex.: pós-confirmação só tem `AdminAddUserToGroup`) | contínuo |
| 0.2 | Esqueleto do projeto em CDK | Projeto CDK em TypeScript | ✅ |
| 0.3 | AWS Budgets de US$ 1 e US$ 5 com alerta por e-mail | Stack separada `BillingGuard` em `us-east-1` (`lib/billing-guard-stack.ts`), a **primeira** a ser implantada | ✅ código (commit `cb223c6`) / ✅ no ar (18/12) |
| 0.3 | Billing Alerts no CloudWatch | Alarme sobre a métrica `EstimatedCharges` (> US$ 1) com e-mail via SNS, na mesma stack + ativar "Receive CloudWatch billing alerts" no console | ✅ código / ✅ ativado e no ar (18/12) |

**Deploy da Fase 0.3 (🔒 conta), antes de qualquer outra stack:**
```bash
npx cdk deploy BillingGuard -c alertEmail=seu-email@exemplo.com
```
Depois: confirmar a assinatura no e-mail "AWS Notification - Subscription Confirmation" e, em **Billing and Cost Management → Billing preferences → Alert preferences**, marcar "Receive CloudWatch billing alerts".

### Fase 1: Identidade e Frontend
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 1.1 | Cognito User Pool com grupos (Passos A a G) | `lib/constructs/auth.ts` + `lambda/post-confirmation` | ✅ |
| 1.1 | Testar AccessDenied e depois a política IAM (Passos F/G) | Deploy real: usuário de teste pela CLI, prints F25 e F25b | ✅ (20/12) |
| 1.2 | Frontend estático: S3 privado como origem do CloudFront com OAC (opção recomendada pelo guia) | Construct `Frontend` (`lib/constructs/frontend.ts`): bucket privado + CloudFront com OAC, outputs `SiteUrl` e `SiteBucketName` | ✅ código / ✅ testado (20/12) |
| 1.3 | Tela de login/cadastro com Amplify | App React (Vite) em `frontend/` com `aws-amplify/auth`: `signUp`, `confirmSignUp`, `signIn`, `fetchAuthSession`, `signOut` | ✅ código / ✅ testado (20/12) |

### Fase 2: Catálogo de Produtos
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 2.1 | Tabela única `Marketplace`, `PK=SELLER#…` / `SK=PRODUCT#…`, GSI por categoria, dentro de 25 GB / 25 WCU / 25 RCU | Construct `Database` (`lib/constructs/database.ts`): tabela `Marketplace` provisionada 5/5 + GSI `CategoryIndex` 5/5, sem auto scaling | ✅ código / ✅ testado (20/12) |
| 2.2 | Bucket de imagens com upload por URL pré-assinada gerada por Lambda | Construct `Images` (`lib/constructs/images.ts`) + Lambda `ImageUpload` (`lambda/image-upload/`): bucket privado, POST pré-assinado de 5 min, até 2 MB, só imagens | ✅ código / ✅ testado (20/12) |
| 2.3 | HTTP API + Cognito Authorizer: listar, criar produto, upload de imagem | Construct `Api` (`lib/constructs/api.ts`) + Lambdas `ListProducts`, `CreateProduct` e a `ImageUpload` da 2.2; throttling, CORS, filtros por vendedor/categoria | ✅ código / ✅ testado (20/12) |
| 2.4 | Telas: vitrine (lista/detalhe) e cadastro do vendedor | `frontend/src/` (`api.ts`, `Showcase.tsx`, `SellerForm.tsx`, `App.tsx`) + fotos pelo CloudFront (`products/*`) | ✅ código / ✅ testado (20/12) |

### Fase 3: Carrinho e Pedidos
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 3.1 | Mesma tabela: `PK=USER#…`, `SK=CART#<productId>` e `SK=ORDER#<orderId>`, GSI por status do pedido | GSI `StatusIndex` (`status` + `createdAt`, 5/5) na `Database`; carrinho e pedidos não mudam a tabela | ✅ código / ✅ testado (20/12) |
| 3.2 | Lambda de pedidos: grava `PENDING` e publica no SQS | Fila `OrdersQueue` (`lib/constructs/queue.ts`), Lambdas do carrinho (`GetCart`, `SetCartItem`, `RemoveCartItem`) e `CreateOrder` (`POST /orders`) | ✅ código / ✅ testado (20/12) |
| 3.3 | Tela de checkout | "Add to cart"/"Sign in to buy" em `Showcase.tsx`, checkout em `Cart.tsx` e, além do guia, "My orders" (`Orders.tsx` + `GET /orders`) | ✅ código / ✅ testado (20/12) |

### Fase 4: Processamento Assíncrono
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 4.1 | SQS recebe "pedido criado" | Fila criada na 3.2 (`CreateOrder` já publica nela); além do guia, DLQ `marketplace-orders-dlq` com 3 tentativas | ✅ código / ✅ testado (20/12) |
| 4.2 | Lambda consumidora (event source mapping) simula pagamento → `APPROVED` | Construct `Payment` (`lib/constructs/payment.ts`) + Lambda `ProcessPayment` (`lambda/process-payment/`); *visibility timeout* da fila em 60 s | ✅ código / ✅ testado (20/12) |
| 4.3 | SNS por e-mail: "Seu pedido #123 foi aprovado!" | Construct `Notifications` (`lib/constructs/notifications.ts`), tópico `marketplace-order-approved`; clientes inscritos na pós-confirmação com filtro por `userId`; a `ProcessPayment` publica | ✅ código / ✅ testado (20/12) |

### Fase 5: Distribuição e Observabilidade
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 5.1 | CloudFront na frente do S3 (já desde a Fase 1) e, opcionalmente, do API Gateway | Behavior `api/*` no CloudFront do site (`lib/constructs/api.ts`), *stage* `api` e `VITE_SITE_URL` única no frontend | ✅ código / ✅ testado (20/12) |
| 5.2 | Route 53 com domínio próprio | Construct `Domain` (`lib/constructs/domain.ts`), liga com `-c domain=...` (stack em us-east-1). **Decisão (08/12/2026): sem domínio**, então fica implementado e não implantado; o site usa o endereço `xxxx.cloudfront.net` | ✅ código / nunca implantado 💲 |
| 5.3 | Dashboard CloudWatch: Lambda, DynamoDB, SQS, dentro de 10 métricas/10 alarmes | Construct `Monitoring` (`lib/constructs/monitoring.ts`): dashboard `marketplace` com 7 gráficos e, além do guia, o alarme da DLQ com e-mail | ✅ código / ✅ testado (20/12) |

### Fase 6: Bônus opcional (VPC/ECS/RDS)
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 6 | Terraform em workspace separado: ECS/Fargate em subnet pública + RDS Single-AZ, `terraform destroy` logo depois | Pasta `terraform/` + API em `container/`, nunca aplicadas por padrão, divididas nas etapas abaixo | ✅ código / ✅ aplicado e destruído (18/12) |
| 6.1 | Rede: subnet pública, sem NAT | `terraform/network.tf`: VPC `10.0.0.0/16`, 2 subnets públicas em 2 zonas, Internet Gateway e tabela de rotas; `versions.tf` (provider AWS `~> 6.0`) e `outputs.tf` | ✅ código / ✅ aplicado e destruído (18/12) |
| 6.2 | RDS Single-AZ | `terraform/database.tf`: PostgreSQL 17 `db.t4g.micro`, privado, senha no Secrets Manager gerada pelo RDS, *subnet group* com as subnets da 6.1 e *security group* fechado | ✅ código / ✅ aplicado e destruído (18/12) |
| 6.3a | (o que o container roda: o guia não diz) | API em `container/` (`GET /health`, `GET /products` no PostgreSQL) + `Dockerfile` | ✅ código / testado com Docker local |
| 6.3b | ECS/Fargate com IP próprio | `terraform/container.tf`: ECR, cluster, *task definition* com o segredo do RDS, *service* com IP público, role de execução com *least privilege*, *security groups* e log group | ✅ código / ✅ aplicado e destruído (18/12) |
| 6.4 | Demo, prints, README e `terraform destroy` | Demo, mídias (V05, F20 a F23) e `terraform destroy` em 18/12; README do portfólio fica para o fim | ✅ (18/12) |

**Rodada final da Fase 6 (🔒 conta, 💲 por hora), depois do `cdk destroy`:**
```bash
cd terraform
terraform init
terraform apply -target=aws_ecr_repository.app   # 1) só o repositório: o service precisa da imagem
REPO=$(terraform output -raw ecr_repository_url)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker build --platform linux/amd64 -t "$REPO:latest" ../container
docker push "$REPO:latest"
terraform plan                                     # 2) conferir o que será criado (e o custo) antes
terraform apply                                    #    o resto; o RDS leva uns 5 a 10 minutos
# IP público do container (muda a cada nova task)
TASK=$(aws ecs list-tasks --cluster marketplace --service-name marketplace-app --query 'taskArns[0]' --output text)
ENI=$(aws ecs describe-tasks --cluster marketplace --tasks "$TASK" --query "tasks[0].attachments[0].details[?name=='networkInterfaceId'].value" --output text)
IP=$(aws ec2 describe-network-interfaces --network-interface-ids "$ENI" --query 'NetworkInterfaces[0].Association.PublicIp' --output text)
curl "http://$IP:8080/health"     # {"status":"ok","database":"PostgreSQL 17.x"}
curl "http://$IP:8080/products"   # os 5 produtos de exemplo
terraform destroy                  # 3) logo depois da demo
```
O que conferir e registrar (prints e vídeo): o `/health` mostrando a versão do PostgreSQL; nos logs do container (CloudWatch, `/ecs/marketplace-container`), "Inserted 5 sample products" e "Listening on port 8080"; o endereço do banco (`terraform output db_endpoint`) resolvendo para um IP privado `10.0.x.x`, sem acesso pela internet; no Secrets Manager, o segredo criado pelo RDS (sem abrir o valor). Depois do `destroy`, conferir no console que não sobrou RDS, snapshot, ECR nem IP público.

## Como validar sem conta
- `npx tsc` confere os tipos.
- `npx cdk synth` gera o CloudFormation sem credenciais (a stack principal só fixa a região, sem conta, e só com `-c domain=...`).
- `npx cdk synth -c domain=example.com` confere o código do domínio próprio (Fase 5.2) sem ligá-lo de verdade.
- O frontend roda localmente com `npm run dev` e é conferido com `npm run build`.
- Fase 6: em `terraform/`, `terraform init` (só baixa o provider), `terraform fmt -check` e `terraform validate`, sem conta. O `plan` e o `apply` precisam de conta e ficam para a rodada final.
- Container da Fase 6 (`container/`), com Docker:
  ```bash
  docker build -t marketplace-container:local container
  docker network create mkt-test
  docker run -d --name mkt-db --network mkt-test -e POSTGRES_DB=marketplace -e POSTGRES_USER=marketplace_admin -e POSTGRES_PASSWORD=localtest postgres:17-alpine
  docker run -d --name mkt-app --network mkt-test -p 8080:8080 -e DB_HOST=mkt-db -e DB_NAME=marketplace -e DB_USER=marketplace_admin -e DB_PASSWORD=localtest -e DB_SSL=false marketplace-container:local
  curl localhost:8080/health && curl localhost:8080/products
  docker rm -f mkt-app mkt-db && docker network rm mkt-test
  ```
