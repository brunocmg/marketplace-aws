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
