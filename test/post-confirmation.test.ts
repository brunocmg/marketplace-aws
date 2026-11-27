import { mockClient } from 'aws-sdk-client-mock';
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { handler } from '../lambda/post-confirmation/index';

const cognitoMock = mockClient(CognitoIdentityProviderClient);

function makeEvent(role?: string, triggerSource = 'PostConfirmation_ConfirmSignUp') {
  return {
    triggerSource,
    userPoolId: 'us-east-1_test',
    userName: 'user-1',
    request: { userAttributes: role ? { 'custom:role': role } : {} },
    response: {},
  } as any;
}

async function run(event: any) {
  return (handler as any)(event, {} as any, () => {});
}

beforeEach(() => {
  cognitoMock.reset();
  cognitoMock.on(AdminAddUserToGroupCommand).resolves({});
});

function requestedGroup() {
  return cognitoMock.commandCalls(AdminAddUserToGroupCommand)[0].args[0].input.GroupName;
}

test('seller goes to the seller group', async () => {
  await run(makeEvent('seller'));
  expect(requestedGroup()).toBe('seller');
});

test('invalid role (admin) falls back to the default group', async () => {
  await run(makeEvent('admin'));
  expect(requestedGroup()).toBe('customer');
});

test('missing role falls back to the default group', async () => {
  await run(makeEvent());
  expect(requestedGroup()).toBe('customer');
});

test('ignores other triggers (e.g. password recovery)', async () => {
  const event = makeEvent('seller', 'PostConfirmation_ConfirmForgotPassword');
  expect(await run(event)).toBe(event);
  expect(cognitoMock.commandCalls(AdminAddUserToGroupCommand)).toHaveLength(0);
});
