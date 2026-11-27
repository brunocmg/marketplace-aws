#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();

new ServerlessMarketplaceStack(app, 'ServerlessMarketplace');
