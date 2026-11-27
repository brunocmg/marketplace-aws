#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const app = new cdk.App();

new ServerlessMarketplaceStack(app, 'ServerlessMarketplace', {
  // Sem `env`: a stack não depende de conta/região para sintetizar,
  // então `cdk synth` e os testes funcionam sem credenciais.
});

// Tags aparecem no Cost Explorer: dá para filtrar o custo só deste projeto
cdk.Tags.of(app).add('projeto', 'serverless-marketplace');
