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

new ServerlessMarketplaceStack(app, 'ServerlessMarketplace');
