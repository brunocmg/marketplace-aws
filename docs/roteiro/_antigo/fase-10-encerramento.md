# Fase 10: Encerramento, CI e portfólio

O projeto está completo. Agora ele precisa: (1) provar que funciona sem depender da sua conta AWS, (2) ficar apresentável para quem visitar o GitHub e (3) não gerar custo depois que você parar de estudar.

---

## Passo A: CI no GitHub Actions

### O que estamos usando e o motivo
O **GitHub Actions** roda a cada push: instala tudo, roda os testes, sintetiza a stack e compila o frontend. É grátis para repositório público e **não precisa de credenciais AWS**, porque tudo isso funciona offline (é o que fizemos desde a Fase 1). O selo verde no README mostra que o código está saudável, mesmo com a infraestrutura desligada.

### Código (`.github/workflows/ci.yml`)
```yaml
name: CI
on:
  push: { branches: [main] }
  pull_request:

jobs:
  testes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }

      - name: Frontend
        working-directory: frontend
        run: npm ci && npm run build

      - name: Infraestrutura e Lambdas
        run: |
          npm ci
          npm test
          npx cdk synth > /dev/null
```

---

## Passo B: Demonstração pública grátis (GitHub Pages)

### O que estamos usando e o motivo
O **modo demo** da Fase 4 roda sem backend. Publicado no **GitHub Pages** (grátis), qualquer pessoa clica no link do README e navega pelo marketplace (catálogo, cadastro, carrinho, pedido mudando de status) sem a sua infraestrutura estar no ar. A faixa amarela "Modo demonstração" deixa claro que os dados são fictícios.

### Código (`frontend/vite.config.ts`)
```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // No GitHub Pages o site fica em /<nome-do-repo>/
  base: process.env.BASE_PATH ?? '/',
});
```

Como o site pode estar num subcaminho, troque `fetch('/config.json')` por:
```typescript
fetch(`${import.meta.env.BASE_URL}config.json`, { cache: 'no-store' })
```

### Código (`.github/workflows/demo.yml`)
```yaml
name: Demo (GitHub Pages)
on:
  push: { branches: [main] }

permissions: { contents: read, pages: write, id-token: write }

jobs:
  publicar:
    runs-on: ubuntu-latest
    environment: { name: github-pages, url: '${{ steps.deploy.outputs.page_url }}' }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm, cache-dependency-path: frontend/package-lock.json }
      - working-directory: frontend
        env: { BASE_PATH: '/${{ github.event.repository.name }}/' }
        run: |
          npm ci
          npm run build
          echo '{ "modo": "demo" }' > dist/config.json
      - uses: actions/upload-pages-artifact@v3
        with: { path: frontend/dist }
      - id: deploy
        uses: actions/deploy-pages@v4
```
No GitHub: **Settings → Pages → Source: GitHub Actions**.

---

## Passo C: README de portfólio

### O que estamos usando e o motivo
O README é a vitrine. Ele precisa mostrar **o que** foi construído, **como** funciona, e ser honesto sobre **o que está e o que não está no ar**. Recrutadores valorizam que você saiba o custo do que constrói.

### Código (`README.md`, modelo: troque o que estiver entre `<>`)
````markdown
# Serverless Marketplace na AWS

![CI](https://github.com/<usuario>/<repo>/actions/workflows/ci.yml/badge.svg)

Marketplace com cadastro de clientes e vendedores, catálogo com imagens, carrinho,
checkout transacional e pagamento assíncrono com notificação por e-mail.
100% serverless e 100% infraestrutura como código (AWS CDK + TypeScript).

**[Ver demonstração](https://<usuario>.github.io/<repo>/)** (modo demo, dados fictícios)

> **Projeto de estudo.** Desenvolvido num clube de estudos para aprender AWS na prática,
> com a meta de **custo zero**. A infraestrutura é criada com `cdk deploy` para testar e
> removida com `cdk destroy` depois. Por isso **não fica no ar permanentemente**.
> A demonstração acima roda só no navegador, sem backend.

## Arquitetura
<cole o diagrama do docs/roteiro/README.md ou uma imagem>

## O que tem
| Funcionalidade | Serviços | Status |
|---|---|---|
| Cadastro/login com perfis cliente e vendedor (JWT) | Cognito, Lambda | ✅ implementado e testado |
| Catálogo e CRUD de produtos | API Gateway HTTP API, Lambda, DynamoDB | ✅ |
| Upload de imagens direto para o S3 (URL pré-assinada, limite 2 MB) | S3, CloudFront | ✅ |
| Carrinho e checkout atômico (sem venda acima do estoque) | DynamoDB Transactions | ✅ |
| Pagamento assíncrono, idempotente, com DLQ e compensação | SQS, SNS | ✅ (pagamento simulado) |
| Dashboard, alarmes e orçamento | CloudWatch, Budgets | ✅ |
| Domínio próprio | Route 53, ACM | ⚙️ implementado, **não implantado** (custo) |

## Decisões de custo
- DynamoDB provisionado em 15/15 unidades (always free: 25/25), testado no CI
- Lambdas ARM64, logs com retenção de 7 dias, throttling na API
- E-mail via SNS (1.000/mês grátis), sem SES
- CloudFront no domínio padrão; Route 53 desligado por padrão
- Orçamento de US$ 1 com alerta de previsão

## O que eu faria diferente em produção
- Padrão outbox (DynamoDB Streams) entre checkout e fila
- Gateway de pagamento real com webhooks
- WebSocket em vez de polling no status do pedido
- Ambientes separados (dev/prod) e deploy pelo CI com OIDC

## Como rodar
```bash
npm ci && npm test              # testes (sem conta AWS)
cd frontend && npm ci && npm run dev   # site em modo demo
```
Deploy (requer conta AWS):
```bash
cd frontend && npm run build && cd ..
npx cdk deploy -c emailNotificacao=voce@exemplo.com
```
Remover tudo: `npx cdk destroy`
````

> Tire **prints** e grave um GIF curto do fluxo enquanto a stack estiver no ar (cadastro → produto → compra → e-mail chegando). É a prova de que funcionou de verdade, e fica no README depois do `destroy`.

---

## Passo D: Desligar tudo e conferir 🔒 conta

### O que estamos usando e o motivo
O `cdk destroy` apaga tudo o que a stack criou (por isso usamos `RemovalPolicy.DESTROY` e `autoDeleteObjects`). Algumas coisas ficam fora da stack e precisam ser conferidas à mão.

### Comandos
```bash
npx cdk destroy
```
```bash
aws cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE \
  --query 'StackSummaries[].StackName'
```
```bash
aws logs describe-log-groups --query 'logGroups[?!retentionInDays].logGroupName'
```
```bash
aws s3 ls
```

O que pode sobrar:
- **`CDKToolkit`** (stack do `cdk bootstrap`): um bucket S3 com os pacotes das Lambdas e um repositório ECR vazio. Custa centavos ou nada. Se não for usar mais o CDK, esvazie o bucket `cdk-...-assets-...` e apague a stack `CDKToolkit`.
- **Log groups sem retenção** (das Lambdas internas do CDK, como a do `autoDeleteObjects`): apague com `aws logs delete-log-group --log-group-name <nome>`.
- **O orçamento (Budgets)** é apagado com a stack. Se quiser manter o alerta para a conta, recrie-o pelo console.

Depois, confira no **Billing → Bills** do mês seguinte se o total ficou em US$ 0,00.
