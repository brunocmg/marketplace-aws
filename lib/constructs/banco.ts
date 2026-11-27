import * as cdk from 'aws-cdk-lib/core';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

const CAPACIDADE = { readCapacity: 5, writeCapacity: 5 };

export class Banco extends Construct {
  public readonly tabela: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.tabela = new dynamodb.Table(this, 'Tabela', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PROVISIONED,
      ...CAPACIDADE,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // didático: apaga junto com a stack
    });

    // Produtos por vendedor
    this.tabela.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
      ...CAPACIDADE,
    });

    // Catálogo público
    this.tabela.addGlobalSecondaryIndex({
      indexName: 'GSI2',
      partitionKey: { name: 'GSI2PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI2SK', type: dynamodb.AttributeType.STRING },
      ...CAPACIDADE,
    });
  }
}
