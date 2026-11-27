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
