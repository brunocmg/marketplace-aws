import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Auth } from './constructs/auth';
import { Frontend } from './constructs/frontend';
import { Database } from './constructs/database';
import { Images } from './constructs/images';

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const auth = new Auth(this, 'Auth');
    const frontend = new Frontend(this, 'Frontend');
    const database = new Database(this, 'Database'); // used by the API Lambdas from Phase 2.3
    const images = new Images(this, 'Images'); // its upload Lambda gets an API route in Phase 2.3

    new cdk.CfnOutput(this, 'UserPoolId', { value: auth.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: auth.userPoolClient.userPoolClientId });
    new cdk.CfnOutput(this, 'SiteUrl', { value: `https://${frontend.distribution.distributionDomainName}` });
    new cdk.CfnOutput(this, 'SiteBucketName', { value: frontend.bucket.bucketName });
  }
}
