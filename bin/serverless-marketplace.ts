#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { BillingGuardStack } from '../lib/billing-guard-stack';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();

// Phase 0: cost protection. Billing metrics only exist in us-east-1.
new BillingGuardStack(app, 'BillingGuard', {
  env: { region: 'us-east-1' },
  alertEmail: app.node.tryGetContext('alertEmail'),
});

// Phase 5.2: custom domain, off by default (this project has none). With `-c domain=...`
// the stack goes to us-east-1, the only region whose certificates CloudFront accepts.
// Without it, the region is the one of the AWS CLI profile.
const domain = app.node.tryGetContext('domain');
new ServerlessMarketplaceStack(app, 'ServerlessMarketplace', {
  env: domain ? { region: 'us-east-1' } : undefined,
  domain,
  alertEmail: app.node.tryGetContext('alertEmail'), // Phase 5.3: e-mail of the DLQ alarm
});
