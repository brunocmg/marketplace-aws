import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { readGroups, reply } from "../shared/http";
import { CART_PREFIX, toCartItem, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers have a cart" });
  }

  const { Items = [] } = await db.send(
    new QueryCommand({
      TableName: process.env.TABLE_NAME!,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :cart)",
      ExpressionAttributeValues: { ":pk": userPk(String(claims.sub)), ":cart": CART_PREFIX },
    }),
  );

  const items = Items.map(toCartItem);
  const totalCents = Items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);

  return reply(200, { items, totalCents });
};
