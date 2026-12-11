# Roteiro do Serverless Marketplace (seguindo o guia oficial)

A fonte da verdade é o [guia oficial](guia-oficial.pdf). Este arquivo só registra **como** cada item do guia vira código aqui, o que já foi feito e as decisões tomadas. O roteiro antigo, montado antes do guia chegar, ficou em [`_antigo/`](_antigo/README.md) apenas como referência.

## Onde paramos (11/12/2026)

- **Fase 2.1 feita** (11/12): construct `Database` (`lib/constructs/database.ts`) com a tabela `Marketplace` (`PK`/`SK`, provisionada 5/5) e o GSI `CategoryIndex` (chave `category` + `SK`, 5/5). Total 10/10 de 25/25, com espaço para o GSI de status da Fase 3. Validado com `tsc` e `cdk synth`.
- **Fase 2.2 feita** (11/12): construct `Images` (`lib/constructs/images.ts`) com bucket privado (CORS só `POST`, `autoDeleteObjects`) e a Lambda `ImageUpload` (`lambda/image-upload/index.ts`), que só aceita o grupo `seller` e gera um POST pré-assinado de 5 min (até 2 MB, só JPEG/PNG/WebP) em `products/<sellerId>/<productId>/`. A role dela só tem `s3:PutObject` em `products/*`. Validado com `tsc` e `cdk synth`.
- **Próxima etapa: Fase 2.3, API de catálogo** (HTTP API + Cognito Authorizer: listar, criar produto e a rota de upload que chama a `ImageUpload`). Começar pelo passo 1 do ciclo: explicar a etapa, **sem implementar**.
- **Pendente para a 2.4:** decidir como a vitrine exibe as fotos, já que o bucket é privado (sugestão: CloudFront `/images/*` com OAC).
- **Fase 1 fechada e commitada** (09/12): 1.1 Cognito + Lambda de pós-confirmação, 1.2 `Frontend` (S3 privado + CloudFront com OAC, com `autoDeleteObjects`), 1.3 app React + Amplify em `frontend/`. Glossário e `CLAUDE.md` atualizados.
- **Antes disso:** Fase 0.2 (esqueleto CDK) e Fase 0.3 em código (`BillingGuard`).
- **Nada foi implantado.** Custo até agora: zero.
- **Rodada final (🔒 conta, ordem obrigatória):** Fase 0.1 (usuário IAM + perfil da CLI) → `cdk bootstrap` → `cdk deploy BillingGuard -c alertEmail=...` e ativar Billing Alerts no console → demais stacks → testes → `cdk destroy`.
  - **Mídias do portfólio:** o usuário quer os melhores prints e vídeo possíveis para o README e o LinkedIn. Antes dos testes, decidir como popular o catálogo (ex.: script de seed com um JSON de produtos, que é além do guia e precisa de aprovação).
  - Testes da Fase 1: Passos F/G (o `AccessDeniedException` proposital, depois a política IAM); preencher `frontend/.env.local` com `UserPoolId`/`UserPoolClientId`; `npm run build` em `frontend/`; `aws s3 sync frontend/dist s3://<SiteBucketName>`; abrir o `SiteUrl`, cadastrar cliente e vendedor e conferir o grupo na tela.

## Decisões

| Tema | Decisão |
|---|---|
| Idioma (27/11) | Código, nomes de recursos e comentários **em inglês**. A estrutura, a ordem e os recursos seguem o guia. Ver o [glossário](GLOSSARIO.md). |
| `autoDeleteObjects` (09/12) | Acrescentado ao bucket do site, com aprovação do usuário: o S3 não apaga bucket com arquivos, e sem isso o `cdk destroy` falharia. Cria uma Lambda auxiliar (free tier). |
| Bucket de imagens (11/12) | Aprovados pelo usuário além do guia: **CORS** só para `POST` (sem ele o navegador não envia direto ao S3), **`autoDeleteObjects`** (igual ao do site) e **POST pré-assinado com limite de 2 MB e só imagens** (o "upload restrito" do guia). A exibição das fotos fica para a 2.4. |
| Seed (11/12) | O guia não tem seed e, com um deploy só, ele não é necessário para os testes. Fica para decidir na rodada final, só para as mídias do portfólio. |
| O que vai além do guia (27/11) | **Só duas correções** necessárias para o cadastro funcionar (detalhes abaixo). Sem testes automatizados e sem retenção de log extra. |
| Itens pagos (27/11 e 08/12) | Route 53: código pronto e desligado, **sem domínio** (não será testado). Fase 6: código pronto e desligado, testada por poucas horas no fim e destruída. |
| Conta AWS (09/12) | O projeto todo vai na **conta do próprio usuário, sem créditos**. Todos os deploys ficam para uma **rodada final de testes**; depois, `destroy` e custo zero. |
| Roteiro no Git (11/12) | `docs/roteiro/` saiu do `.gitignore`: o material de estudo (guia, roteiro, glossário e `_antigo/`) fica no portfólio. Nada de dados pessoais nesses arquivos. |
| Método (09/12) | Etapa a etapa: explicar → o usuário pergunta e resume → implementar → o usuário commita. Ver o `CLAUDE.md` na raiz. |

### As duas correções em relação ao guia
1. **`addTrigger`**: o guia cria a Lambda de pós-confirmação mas nunca a liga ao User Pool. O próprio guia espera ver um `AccessDeniedException` nos logs, o que só acontece se a Lambda for chamada.
2. **`custom:role`**: o Passo D cria o atributo `role`, mas os Passos E e F leem `custom:perfil`, que não existe. Sem a correção, todo mundo cairia no grupo padrão.

## Fases e progresso

Legenda: ✅ feito · ⏳ próximo · ⬜ pendente · 🔒 precisa de conta · 💲 pago

### Fase 0: Fundamentos
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 0.1 | Usuário/role IAM de desenvolvimento (nunca usar root) | Passo a passo na AWS CLI, feito uma vez por conta | ⬜ 🔒 |
| 0.1 | Roles de execução de cada Lambda com least privilege | Cada Lambda ganha só os `grant*` de que precisa (ex.: pós-confirmação só tem `AdminAddUserToGroup`) | contínuo |
| 0.2 | Esqueleto do projeto em CDK | Projeto CDK em TypeScript | ✅ |
| 0.3 | AWS Budgets de US$ 1 e US$ 5 com alerta por e-mail | Stack separada `BillingGuard` em `us-east-1` (`lib/billing-guard-stack.ts`), a **primeira** a ser implantada | ✅ código (commit `cb223c6`) / 🔒 deploy |
| 0.3 | Billing Alerts no CloudWatch | Alarme sobre a métrica `EstimatedCharges` (> US$ 1) com e-mail via SNS, na mesma stack + ativar "Receive CloudWatch billing alerts" no console | ✅ código / 🔒 ativação e deploy |

**Deploy da Fase 0.3 (🔒 conta), antes de qualquer outra stack:**
```bash
npx cdk deploy BillingGuard -c alertEmail=seu-email@exemplo.com
```
Depois: confirmar a assinatura no e-mail "AWS Notification - Subscription Confirmation" e, em **Billing and Cost Management → Billing preferences → Alert preferences**, marcar "Receive CloudWatch billing alerts".

### Fase 1: Identidade e Frontend
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 1.1 | Cognito User Pool com grupos (Passos A a G) | `lib/constructs/auth.ts` + `lambda/post-confirmation` | ✅ |
| 1.1 | Testar AccessDenied e depois a política IAM (Passos F/G) | Deploy real | ⬜ 🔒 |
| 1.2 | Frontend estático: S3 privado como origem do CloudFront com OAC (opção recomendada pelo guia) | Construct `Frontend` (`lib/constructs/frontend.ts`): bucket privado + CloudFront com OAC, outputs `SiteUrl` e `SiteBucketName` | ✅ código / 🔒 deploy |
| 1.3 | Tela de login/cadastro com Amplify | App React (Vite) em `frontend/` com `aws-amplify/auth`: `signUp`, `confirmSignUp`, `signIn`, `fetchAuthSession`, `signOut` | ✅ código / 🔒 teste real |

### Fase 2: Catálogo de Produtos
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 2.1 | Tabela única `Marketplace`, `PK=SELLER#…` / `SK=PRODUCT#…`, GSI por categoria, dentro de 25 GB / 25 WCU / 25 RCU | Construct `Database` (`lib/constructs/database.ts`): tabela `Marketplace` provisionada 5/5 + GSI `CategoryIndex` 5/5, sem auto scaling | ✅ código / 🔒 deploy |
| 2.2 | Bucket de imagens com upload por URL pré-assinada gerada por Lambda | Construct `Images` (`lib/constructs/images.ts`) + Lambda `ImageUpload` (`lambda/image-upload/`): bucket privado, POST pré-assinado de 5 min, até 2 MB, só imagens | ✅ código / 🔒 deploy |
| 2.3 | HTTP API + Cognito Authorizer: listar, criar produto, upload de imagem | Construct `Api` + Lambdas de produtos | ⏳ |
| 2.4 | Telas: vitrine (lista/detalhe) e cadastro do vendedor | `frontend/` | ⬜ |

### Fase 3: Carrinho e Pedidos
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 3.1 | Mesma tabela: `PK=USER#…`, `SK=CART#<productId>` e `SK=ORDER#<orderId>`, GSI por status do pedido | Novo GSI na `Database` | ⬜ |
| 3.2 | Lambda de pedidos: grava `PENDING` e publica no SQS | Lambda `orders` | ⬜ |
| 3.3 | Tela de checkout | `frontend/` | ⬜ |

### Fase 4: Processamento Assíncrono
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 4.1 | SQS recebe "pedido criado" | Fila (+ DLQ) | ⬜ |
| 4.2 | Lambda consumidora (event source mapping) simula pagamento → `APPROVED` | Lambda `payment` | ⬜ |
| 4.3 | SNS por e-mail: "Seu pedido #123 foi aprovado!" | Tópico SNS | ⬜ |

### Fase 5: Distribuição e Observabilidade
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 5.1 | CloudFront na frente do S3 (já desde a Fase 1) e, opcionalmente, do API Gateway | Novo behavior `/api/*` | ⬜ |
| 5.2 | Route 53 com domínio próprio | Código pronto, liga com `-c domain=...`. **Decisão (08/12/2026): sem domínio**, então fica implementado e não implantado; o site usa o endereço `xxxx.cloudfront.net` | ⬜ 💲 |
| 5.3 | Dashboard CloudWatch: Lambda, DynamoDB, SQS, dentro de 10 métricas/10 alarmes | Construct `Monitoring` | ⬜ |

### Fase 6: Bônus opcional (VPC/ECS/RDS)
| # | Item do guia | Como fica aqui | Status |
|---|---|---|---|
| 6 | Terraform em workspace separado: ECS/Fargate em subnet pública + RDS Single-AZ, `terraform destroy` logo depois | Pasta `terraform/`, nunca aplicada por padrão | ⬜ 💲 |

## Como validar sem conta
- `npx tsc` confere os tipos.
- `npx cdk synth` gera o CloudFormation sem credenciais (a stack principal não tem `env`).
- O frontend (quando existir) roda localmente com `npm run dev`.
