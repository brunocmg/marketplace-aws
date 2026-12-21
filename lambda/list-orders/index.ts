import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { readGroups, reply } from "../shared/http";
import { ORDER_PREFIX, toOrder, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers have orders" });
  }

  const { Items = [] } = await db.send(
    new QueryCommand({
      TableName: process.env.TABLE_NAME!,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :order)",
      ExpressionAttributeValues: { ":pk": userPk(String(claims.sub)), ":order": ORDER_PREFIX },
    }),
  );

  const orders = Items.map(toOrder).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return reply(200, { orders });
};
