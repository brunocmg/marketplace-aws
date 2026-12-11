# Fase 1 (continuação): Identidade, correções e testes

Os passos A a G do guia já estão no repositório. Esta continuação corrige o que impede o deploy, liga a Lambda ao Cognito (o guia esqueceu) e cria testes que rodam **sem conta AWS**.

> **Dois erros que vêm do próprio guia** (se a versão completa chegar, confira se foram corrigidos):
> 1. O Passo D cria o atributo `custom:role`, mas os Passos E e F leem `custom:perfil`. Com isso todo mundo cai no grupo `cliente`.
> 2. Nenhum passo chama `userPool.addTrigger(...)`. A Lambda existe, mas o Cognito nunca a executa.

---

## Passo H: Corrigir a stack e os nomes de arquivo

### O que estamos usando e o motivo
Hoje `npx cdk synth` falha por dois motivos:
- A stack cria `new Autenticacao(this, 'Autenticacao')` **duas vezes**. No CDK cada construct precisa de um id único dentro do mesmo pai. No guia, o Passo B **substitui** a linha do Passo A, não acrescenta outra.
- O `cdk.json` ainda aponta para `bin/aws-project.ts`, que foi renomeado.

Aproveitamos para corrigir "serveless" para "serverless" (o guia usa `serverless-marketplace-stack.ts`) e dar um nome de verdade à stack no CloudFormation.

### Comandos
```bash
git mv bin/serveless-marketplace.ts bin/serverless-marketplace.ts
git mv lib/serveless-marketplace-stack.ts lib/serverless-marketplace-stack.ts
rm -rf cdk.out
```
O teste de exemplo `test/aws-project.test.ts` fica até o Passo L. Sem nenhum teste, o `npm test` falharia.

### Código
`cdk.json` (só a linha `app`):
```json
"app": "npx tsc && npx tsx bin/serverless-marketplace.ts",
```

`bin/serverless-marketplace.ts`:
```typescript
#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();

new ServerlessMarketplaceStack(app, 'ServerlessMarketplace', {
  // Sem `env`: a stack não depende de conta/região para sintetizar,
  // então `cdk synth` e os testes funcionam sem credenciais.
});

// Tags aparecem no Cost Explorer: dá para filtrar o custo só deste projeto
cdk.Tags.of(app).add('projeto', 'serverless-marketplace');
```

`lib/serverless-marketplace-stack.ts`:
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Autenticacao } from './constructs/autenticacao';

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const autenticacao = new Autenticacao(this, 'Autenticacao'); // UMA vez só

    new cdk.CfnOutput(this, 'UserPoolId', { value: autenticacao.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: autenticacao.userPoolClient.userPoolClientId });
  }
}
```

> Se você já tinha feito deploy com o nome antigo `AwsProjectStack`, rode `npx cdk destroy AwsProjectStack` **antes** de trocar o nome. Senão ficam duas stacks na conta.

---

## Passo I: Ligar a Lambda ao User Pool (trigger)

### O que estamos usando e o motivo
O **trigger de Pós-confirmação** é a configuração que diz ao Cognito: "depois que alguém confirmar o e-mail, chame esta Lambda". O `addTrigger` faz duas coisas: grava a Lambda na configuração do User Pool e cria a permissão (resource policy) para o Cognito poder invocá-la.

**Sobre o `resourceName: '*'` do Passo G:** o ideal seria limitar ao ARN deste User Pool. Só que o User Pool depende da Lambda (trigger), e se a política da Lambda dependesse do User Pool teríamos uma **dependência circular**, que o CloudFormation recusa. O `*` continua restrito a uma única ação e a esta conta/região, e é a solução usada na documentação do CDK.

### Código (em `autenticacao.ts`, logo depois do `new cognito.UserPool(...)`)
```typescript
this.userPool.addTrigger(cognito.UserPoolOperation.POST_CONFIRMATION, posConfirmacao);
```

Aproveite para dar retenção curta ao log da Lambda (regra de custo nº 3). No `new NodejsFunction(...)`:
```typescript
import * as logs from 'aws-cdk-lib/aws-logs';

// dentro das props do NodejsFunction:
logGroup: new logs.LogGroup(this, 'PosConfirmacaoLogs', {
  retention: logs.RetentionDays.ONE_WEEK,
  removalPolicy: cdk.RemovalPolicy.DESTROY,
}),
```

---

## Passo J: Alinhar o nome do atributo (`custom:role`)

### O que estamos usando e o motivo
Todo atributo customizado do Cognito ganha o prefixo `custom:`. Como o construct cria `role`, o nome real é `custom:role`. A Lambda precisa ler esse nome, e o frontend precisa enviar esse nome no cadastro.

### Código (`lambda/pos-confirmacao/index.ts`)
```typescript
const perfilEscolhido = event.request.userAttributes['custom:role'];
```

---

## Passo K: Declarar as dependências

### O que estamos usando e o motivo
O `@aws-sdk/client-cognito-identity-provider` está na `node_modules`, mas **não** está no `package.json`. O `esbuild` só existe porque o `tsx` depende dele. Em outra máquina, ou no CI (Fase 10), um `npm ci` não instalaria nenhum dos dois. Sem `esbuild`, o CDK tenta empacotar as Lambdas usando Docker.

O `aws-sdk-client-mock` serve para testar a Lambda sem falar com a AWS de verdade.

### Comandos
```bash
npm install --save-dev esbuild @aws-sdk/client-cognito-identity-provider aws-sdk-client-mock
```

> O SDK fica em `devDependencies` porque o runtime Node.js 22 da Lambda já traz o AWS SDK v3. O `NodejsFunction` deixa `@aws-sdk/*` fora do pacote por padrão.

---

## Passo L: Testes de infraestrutura

### O que estamos usando e o motivo
O módulo `aws-cdk-lib/assertions` sintetiza a stack em memória e permite verificar o CloudFormation gerado. É o nosso "deploy de mentira": pega erros como o construct duplicado e o trigger esquecido **sem precisar de conta**.

### Comandos
```bash
rm test/aws-project.test.ts
```

### Código (`test/autenticacao.test.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();
const stack = new ServerlessMarketplaceStack(app, 'Teste');
const template = Template.fromStack(stack);

test('User Pool tem o atributo role e o trigger de pós-confirmação', () => {
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    Schema: Match.arrayWith([Match.objectLike({ Name: 'role', Mutable: false })]),
    LambdaConfig: { PostConfirmation: Match.anyValue() },
  });
});

test('existem os grupos cliente e vendedor', () => {
  template.resourceCountIs('AWS::Cognito::UserPoolGroup', 2);
  template.hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'vendedor' });
});

test('App Client não tem secret (roda no navegador)', () => {
  template.hasResourceProperties('AWS::Cognito::UserPoolClient', { GenerateSecret: false });
});

test('Lambda só pode adicionar usuário a grupo', () => {
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({ Action: 'cognito-idp:AdminAddUserToGroup', Effect: 'Allow' }),
      ]),
    },
  });
});
```

---

## Passo M: Teste da Lambda de pós-confirmação

### O que estamos usando e o motivo
Com `mockClient(...)` do `aws-sdk-client-mock`, o `cognito.send(...)` da Lambda é interceptado: nada vai para a AWS, e conseguimos verificar **qual grupo** a Lambda pediu. Testamos o caso mais importante de segurança: alguém tentar se cadastrar como `admin`.

### Código (`test/pos-confirmacao.test.ts`)
```typescript
import { mockClient } from 'aws-sdk-client-mock';
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { handler } from '../lambda/pos-confirmacao/index';

const cognitoMock = mockClient(CognitoIdentityProviderClient);

function evento(role?: string, triggerSource = 'PostConfirmation_ConfirmSignUp') {
  return {
    triggerSource,
    userPoolId: 'us-east-1_teste',
    userName: 'usuario-1',
    request: { userAttributes: role ? { 'custom:role': role } : {} },
    response: {},
  } as any;
}

async function executar(ev: any) {
  return (handler as any)(ev, {} as any, () => {});
}

beforeEach(() => {
  cognitoMock.reset();
  cognitoMock.on(AdminAddUserToGroupCommand).resolves({});
});

function grupoPedido() {
  return cognitoMock.commandCalls(AdminAddUserToGroupCommand)[0].args[0].input.GroupName;
}

test('vendedor vai para o grupo vendedor', async () => {
  await executar(evento('vendedor'));
  expect(grupoPedido()).toBe('vendedor');
});

test('perfil inválido (admin) cai no grupo padrão', async () => {
  await executar(evento('admin'));
  expect(grupoPedido()).toBe('cliente');
});

test('sem perfil cai no grupo padrão', async () => {
  await executar(evento());
  expect(grupoPedido()).toBe('cliente');
});

test('ignora outros gatilhos (ex.: recuperação de senha)', async () => {
  const ev = evento('vendedor', 'PostConfirmation_ConfirmForgotPassword');
  expect(await executar(ev)).toBe(ev);
  expect(cognitoMock.commandCalls(AdminAddUserToGroupCommand)).toHaveLength(0);
});
```

### Comandos
```bash
npm test
npx cdk synth > /dev/null && echo "synth ok"
```

---

## Passo N: Deploy e teste real 🔒 conta

### O que estamos usando e o motivo
Aqui validamos a fase inteira com a AWS de verdade, pela AWS CLI: cadastro → código no e-mail → confirmação → usuário no grupo certo.

### Comandos
```bash
npx cdk deploy --outputs-file cdk-outputs.json
```
Pegue `UserPoolId` e `UserPoolClientId` no terminal (ou em `cdk-outputs.json`, que deve ir para o `.gitignore`).

```bash
aws cognito-idp sign-up --client-id <CLIENT_ID> \
  --username seu-email@exemplo.com --password 'Senha1234' \
  --user-attributes Name=email,Value=seu-email@exemplo.com Name=custom:role,Value=vendedor

aws cognito-idp confirm-sign-up --client-id <CLIENT_ID> \
  --username seu-email@exemplo.com --confirmation-code <CODIGO_DO_EMAIL>

aws cognito-idp admin-list-groups-for-user --user-pool-id <POOL_ID> \
  --username seu-email@exemplo.com
```
O último comando deve mostrar o grupo `vendedor`. Se não mostrar, veja os logs. Como criamos o log group no CDK, o nome é gerado: procure o que começa com `ServerlessMarketplace`.
```bash
aws logs describe-log-groups --log-group-name-prefix ServerlessMarketplace --query 'logGroups[].logGroupName'
aws logs tail <nome-do-log-group> --since 10m
```

> **Custo:** o Cognito é grátis até 10.000 usuários ativos por mês. Ele envia até 50 e-mails/dia sem configurar SES, o que basta para estudo.
