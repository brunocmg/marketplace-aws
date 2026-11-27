import * as cdk from 'aws-cdk-lib/core';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();
const stack = new ServerlessMarketplaceStack(app, 'Test');
const template = Template.fromStack(stack);

test('user pool has the role attribute and the post-confirmation trigger', () => {
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    Schema: Match.arrayWith([Match.objectLike({ Name: 'role', Mutable: false })]),
    LambdaConfig: { PostConfirmation: Match.anyValue() },
  });
});

test('customer and seller groups exist', () => {
  template.resourceCountIs('AWS::Cognito::UserPoolGroup', 2);
  template.hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'customer' });
  template.hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'seller' });
});

test('app client has no secret (it runs in the browser)', () => {
  template.hasResourceProperties('AWS::Cognito::UserPoolClient', { GenerateSecret: false });
});

test('lambda can only add a user to a group', () => {
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({ Action: 'cognito-idp:AdminAddUserToGroup', Effect: 'Allow' }),
      ]),
    },
  });
});
