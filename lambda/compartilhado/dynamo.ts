import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

// DYNAMO_ENDPOINT só existe quando testamos com o DynamoDB Local (Passo E)
const cliente = new DynamoDBClient(
  process.env.DYNAMO_ENDPOINT ? { endpoint: process.env.DYNAMO_ENDPOINT } : {},
);

export const db = DynamoDBDocumentClient.from(cliente, {
  marshallOptions: { removeUndefinedValues: true },
});

export function nomeTabela(): string {
  const nome = process.env.TABELA;
  if (!nome) throw new Error('Variável de ambiente TABELA não definida');
  return nome;
}
