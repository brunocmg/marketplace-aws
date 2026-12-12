# Serverless Marketplace (projeto de estudo)

Marketplace serverless na AWS (cadastro de cliente e vendedor, catálogo, carrinho, pedidos, pagamento assíncrono simulado e monitoramento), escrito com **AWS CDK em TypeScript**. É um projeto de um clube de estudos: o objetivo principal é o usuário **aprender**, não terminar rápido. No fim ele vira portfólio, com custo zero.

## Onde está cada coisa

| Arquivo | Para que serve |
|---|---|
| `docs/roteiro/guia-oficial.pdf` | **Fonte da verdade.** Guia do clube, fases 0 a 6. Só a Fase 1 tem código detalhado. |
| `docs/roteiro/README.md` | Mapa de cada item do guia para o código, **progresso** e **"Onde paramos"**. Leia antes de qualquer etapa. |
| `docs/roteiro/GLOSSARIO.md` | Conceitos explicados de forma simples e a tabela de nomes guia (PT) → código (EN). |
| `docs/roteiro/_antigo/` | Roteiro feito antes do guia chegar. **Não seguir**: é só referência histórica. |

`docs/roteiro/` vai para o Git (desde 11/12/2026): o material de estudo fica no portfólio junto com o código. Por isso vale a mesma regra do código: nada de e-mail, ID de conta ou credenciais nesses arquivos.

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
- `docs/roteiro/README.md`: marcar o item como ✅ e atualizar **"Onde paramos"** (o que foi feito e qual é a próxima etapa). Assim, mesmo se o chat cair no meio da fase, nada se perde.

**Ao fim de cada fase** (fechamento completo, antes de o usuário reiniciar o chat):
1. `docs/roteiro/README.md`: conferir a fase inteira e o "Onde paramos" apontando para a primeira etapa da próxima fase.
2. `docs/roteiro/GLOSSARIO.md`: acrescentar os conceitos novos da fase, em linguagem simples, e os nomes novos (guia → código).
3. `CLAUDE.md`: atualizar a **Estrutura do código** (arquivos novos) e qualquer regra ou decisão nova.
4. Avisar o usuário que a fase está fechada, entregar a mensagem de commit (`docs: ...`) e sugerir abrir um chat novo.

## Regras do projeto

- **Seguir o guia oficial 100%.** O que foi feito diferente é refeito.
- **Código em inglês**: identificadores, comentários, nomes de recursos, mensagens de erro, textos de tela. A estrutura e a ordem seguem o guia. Nomes: ver `GLOSSARIO.md` (grupos `customer`/`seller`, status `PENDING`/`APPROVED`).
- **Nada além do guia, a não ser duas correções** que fazem o cadastro funcionar:
  1. `userPool.addTrigger(POST_CONFIRMATION, ...)`: o guia esquece de ligar a Lambda ao Cognito;
  2. a Lambda lê `custom:role`: o guia cria `role` mas lê `custom:perfil`, que não existe.
  Acréscimos aprovados pelo usuário: `autoDeleteObjects` nos buckets do site e de imagens, para o `cdk destroy` funcionar com arquivos dentro; no bucket de imagens, CORS só para `POST` e POST pré-assinado com limite de 2 MB e só imagens; na API, CORS, throttling (10 req/s), `imageKey` gravado no produto e categorias fixas; fotos entregues pelo CloudFront do site (`products/*` → bucket de imagens, com OAC).
  Sem testes automatizados, sem retenção de log customizada, sem tags. Antes de acrescentar algo que o guia não pede, **pergunte**.
- **Custo mínimo.** A conta AWS é do usuário e **não tem créditos**.
  - **Nenhum deploy até a rodada final de testes.** Tudo que precisa de conta fica para o fim. Até lá, valide só localmente.
  - Na rodada final, a ordem é: usuário IAM (Fase 0.1) → deploy da `BillingGuard` → demais stacks → testes → `cdk destroy`.
  - Depois de publicado no portfólio, o projeto fica **com custo zero** (tudo destruído).
  - **Sem domínio próprio:** o código do Route 53 (Fase 5.2) fica pronto e desligado por flag. O site usa `xxxx.cloudfront.net`.
  - **Fase 6** (Terraform ECS/RDS): código pronto, nunca aplicado por padrão. O usuário vai testar por poucas horas no fim e destruir.
  - Prefira recursos do free tier permanente (Lambda, DynamoDB provisionado ≤ 25 RCU/WCU, Cognito, SQS, SNS, CloudFront). Nada de NAT Gateway, RDS ligado, Secrets Manager ou KMS com chave própria fora da Fase 6.
- **Nunca coloque no repositório** e-mail, ID de conta, chaves ou credenciais. O e-mail de alerta entra por contexto: `-c alertEmail=...`.

## Estrutura do código

```
bin/serverless-marketplace.ts       ponto de entrada: cria as stacks BillingGuard e ServerlessMarketplace
lib/billing-guard-stack.ts          Fase 0.3: budgets de US$ 1 e 5 + alarme EstimatedCharges (us-east-1)
lib/serverless-marketplace-stack.ts stack principal: junta os constructs e expõe os outputs
lib/constructs/auth.ts              Fase 1.1: User Pool, App Client, grupos, Lambda de pós-confirmação, política IAM
lib/constructs/frontend.ts          Fase 1.2: bucket S3 privado + CloudFront com OAC (autoDeleteObjects)
lib/constructs/database.ts          Fase 2.1: tabela Marketplace (PK/SK, provisionada 5/5) + GSI CategoryIndex (5/5)
lib/constructs/images.ts            Fase 2.2: bucket de fotos privado, Lambda ImageUpload e o caminho products/* no CloudFront
lib/constructs/api.ts               Fase 2.3: HTTP API com Cognito Authorizer, throttling, CORS e as Lambdas de produtos
lambda/post-confirmation/index.ts   coloca o usuário no grupo customer ou seller
lambda/shared/                      utilitários das Lambdas da API: http.ts (respostas, grupos) e products.ts (chaves, categorias)
lambda/list-products/index.ts       GET /products (pública): filtros category/sellerId, Scan paginado sem filtro
lambda/create-product/index.ts      POST /products (seller): valida e grava em SELLER#<sub> / PRODUCT#<uuid>
lambda/image-upload/index.ts        POST /products/{productId}/image (seller): grava o imageKey e gera o POST pré-assinado
frontend/                           Fase 1.3: app React (Vite) com Amplify; tsconfig próprio, excluído do tsconfig da raiz
frontend/src/App.tsx                cabeçalho, navegação e telas de cadastro, confirmação e login (grupo e sub lidos do ID token)
frontend/src/Showcase.tsx           Fase 2.4: vitrine aberta a todos (filtros, "Load more", detalhe)
frontend/src/SellerForm.tsx         Fase 2.4: formulário do vendedor (cria o produto e envia a foto)
frontend/src/api.ts                 cliente da API (access token no Authorization, upload em 3 passos, URL das fotos)
frontend/src/amplify.ts             configura o Amplify com VITE_USER_POOL_ID e VITE_USER_POOL_CLIENT_ID
frontend/.env.example               modelo do frontend/.env (fora do Git), preenchido com os outputs do deploy
```

## Comandos

```bash
npx tsc                                   # confere os tipos
npx cdk synth                             # gera o CloudFormation, sem conta AWS
npx cdk synth -c alertEmail=x@exemplo.com # idem, criando também os budgets
cd frontend && npm run build              # confere tipos e gera o site em frontend/dist
cd frontend && npm run dev                # roda o site localmente (login e API reais só após o deploy)
```

- **Não rode `cdk deploy`** fora da rodada final combinada com o usuário.
- `npm test` falha (não há testes, por decisão do usuário). Ignore.
