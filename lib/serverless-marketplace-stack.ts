import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Auth } from './constructs/auth';
import { Frontend } from './constructs/frontend';

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const auth = new Auth(this, 'Auth');
    const frontend = new Frontend(this, 'Frontend');

    new cdk.CfnOutput(this, 'UserPoolId', { value: auth.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: auth.userPoolClient.userPoolClientId });
    new cdk.CfnOutput(this, 'SiteUrl', { value: `https://${frontend.distribution.distributionDomainName}` });
    new cdk.CfnOutput(this, 'SiteBucketName', { value: frontend.bucket.bucketName });
  }
}
