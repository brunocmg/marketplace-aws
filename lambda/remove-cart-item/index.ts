import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { readGroups, reply } from "../shared/http";
import { ID_PATTERN } from "../shared/products";
import { cartSk, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers have a cart" });
  }

  const productId = event.pathParameters?.productId;
  if (!productId || !ID_PATTERN.test(productId)) {
    return reply(400, { error: "Invalid productId" });
  }

  await db.send(
    new DeleteCommand({
      TableName: process.env.TABLE_NAME!,
      Key: { PK: userPk(String(claims.sub)), SK: cartSk(productId) },
    }),
  );

  return { statusCode: 204 };
};
