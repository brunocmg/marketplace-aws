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
import { Domain } from './constructs/domain';
import { Monitoring } from './constructs/monitoring';

export interface ServerlessMarketplaceStackProps extends cdk.StackProps {
  domain?: string; // Phase 5.2: custom domain, only with `-c domain=...` (off in this project)
  alertEmail?: string; // Phase 5.3: e-mail of the DLQ alarm, from `-c alertEmail=...`
}

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: ServerlessMarketplaceStackProps = {}) {
    super(scope, id, props);

    const notifications = new Notifications(this, 'Notifications');
    const auth = new Auth(this, 'Auth', {
      orderApprovedTopic: notifications.orderApprovedTopic,
    });
    const domain = props.domain ? new Domain(this, 'Domain', { domainName: props.domain }) : undefined;
    const frontend = new Frontend(this, 'Frontend', {
      customDomain: domain && { domainName: domain.domainName, certificate: domain.certificate },
    });
    domain?.pointTo(frontend.distribution);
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
    const payment = new Payment(this, 'Payment', {
      table: database.table,
      ordersQueue: ordersQueue.queue,
      orderApprovedTopic: notifications.orderApprovedTopic,
    });
    new Monitoring(this, 'Monitoring', {
      functions: [
        auth.postConfirmationFunction,
        images.uploadFunction,
        ...api.functions,
        payment.processPaymentFunction,
      ],
      table: database.table,
      ordersQueue: ordersQueue.queue,
      deadLetterQueue: ordersQueue.deadLetterQueue,
      alertEmail: props.alertEmail,
    });

    new cdk.CfnOutput(this, 'UserPoolId', { value: auth.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: auth.userPoolClient.userPoolClientId });
    new cdk.CfnOutput(this, 'SiteUrl', {
      value: `https://${domain ? domain.domainName : frontend.distribution.distributionDomainName}`,
    });
    if (domain) {
      // Goes in the domain registrar, so the internet finds the hosted zone
      new cdk.CfnOutput(this, 'NameServers', {
        value: cdk.Fn.join(', ', domain.zone.hostedZoneNameServers!),
      });
    }
    new cdk.CfnOutput(this, 'SiteBucketName', { value: frontend.bucket.bucketName });
    new cdk.CfnOutput(this, 'ApiUrl', { value: api.url });
  }
}
