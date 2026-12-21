#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { BillingGuardStack } from '../lib/billing-guard-stack';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();

new BillingGuardStack(app, 'BillingGuard', {
  env: { region: 'us-east-1' },
  alertEmail: app.node.tryGetContext('alertEmail'),
});

const domain = app.node.tryGetContext('domain');
new ServerlessMarketplaceStack(app, 'ServerlessMarketplace', {
  env: domain ? { region: 'us-east-1' } : undefined,
  domain,
  alertEmail: app.node.tryGetContext('alertEmail'),
});
