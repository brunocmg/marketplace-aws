import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { readGroups, reply } from "../shared/http";
import { ID_PATTERN } from "../shared/products";
import { cartSk, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// Protected route: DELETE /cart/{productId} (only customers)
export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers have a cart" });
  }

  const productId = event.pathParameters?.productId;
  if (!productId || !ID_PATTERN.test(productId)) {
    return reply(400, { error: "Invalid productId" });
  }

  // The drawer comes from the token: each user can only touch their own cart.
  // Deleting something that is not there is not an error (same result: not in the cart).
  await db.send(
    new DeleteCommand({
      TableName: process.env.TABLE_NAME!,
      Key: { PK: userPk(String(claims.sub)), SK: cartSk(productId) },
    }),
  );

  return { statusCode: 204 }; // "done, nothing to send back"
};
