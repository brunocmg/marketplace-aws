import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Autenticacao } from './constructs/autenticacao';
import { Banco } from './constructs/banco';

export class ServerlessMarketplaceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const autenticacao = new Autenticacao(this, 'Autenticacao'); // UMA vez só

    new cdk.CfnOutput(this, 'UserPoolId', { value: autenticacao.userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: autenticacao.userPoolClient.userPoolClientId });

    const banco = new Banco(this, 'Banco');

    new cdk.CfnOutput(this, 'TabelaNome', { value: banco.tabela.tableName });
  }
}
