#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();

new ServerlessMarketplaceStack(app, 'ServerlessMarketplace', {
  // No `env`: the stack does not depend on an account/region to synthesize,
  // so `cdk synth` and the tests work without credentials.
});

// Tags show up in Cost Explorer: lets you filter the cost of this project only
cdk.Tags.of(app).add('project', 'serverless-marketplace');
