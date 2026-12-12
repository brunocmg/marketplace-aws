import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Auth } from './constructs/auth';
import { Frontend } from './constructs/frontend';
import { Database } from './constructs/database';
import { Images } from './constructs/images';
import { Api } from './constructs/api';
import { OrdersQueue } from './constructs/queue';
import { Payment } from './constructs/payment';
import { Notifications } from './constructs/notifications';

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const notifications = new Notifications(this, 'Notifications');
    const auth = new Auth(this, 'Auth', {
      orderApprovedTopic: notifications.orderApprovedTopic,
    });
    const frontend = new Frontend(this, 'Frontend');
    const database = new Database(this, 'Database');
    const images = new Images(this, 'Images', {
      table: database.table,
      distribution: frontend.distribution,
    });
    const ordersQueue = new OrdersQueue(this, 'OrdersQueue');
    const api = new Api(this, 'Api', {
      userPool: auth.userPool,
      userPoolClient: auth.userPoolClient,
      table: database.table,
      imageUploadFunction: images.uploadFunction,
      ordersQueue: ordersQueue.queue,
      distribution: frontend.distribution,
    });
    new Payment(this, 'Payment', {
      table: database.table,
      ordersQueue: ordersQueue.queue,
      orderApprovedTopic: notifications.orderApprovedTopic,
    });

    new cdk.CfnOutput(this, 'UserPoolId', { value: auth.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: auth.userPoolClient.userPoolClientId });
    new cdk.CfnOutput(this, 'SiteUrl', { value: `https://${frontend.distribution.distributionDomainName}` });
    new cdk.CfnOutput(this, 'SiteBucketName', { value: frontend.bucket.bucketName });
    new cdk.CfnOutput(this, 'ApiUrl', { value: api.url });
  }
}
