import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Auth } from './constructs/auth';
import { Database } from './constructs/database';

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const auth = new Auth(this, 'Auth');

    new cdk.CfnOutput(this, 'UserPoolId', { value: auth.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: auth.userPoolClient.userPoolClientId });

    const database = new Database(this, 'Database');

    new cdk.CfnOutput(this, 'TableName', { value: database.table.tableName });
  }
}
