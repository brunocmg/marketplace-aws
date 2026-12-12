import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { readGroups, reply } from "../shared/http";
import { CART_PREFIX, toCartItem, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// Protected route: GET /cart (only customers)
export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers have a cart" });
  }

  // One Query opens the user's drawer and takes only the CART# folders
  const { Items = [] } = await db.send(
    new QueryCommand({
      TableName: process.env.TABLE_NAME!,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :cart)",
      ExpressionAttributeValues: { ":pk": userPk(String(claims.sub)), ":cart": CART_PREFIX },
    }),
  );

  const items = Items.map(toCartItem);
  // Estimate with the prices copied into the cart; the order uses the current ones
  const totalCents = Items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);

  return reply(200, { items, totalCents });
};
