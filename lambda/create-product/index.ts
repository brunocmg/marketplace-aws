import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { parseBody, readGroups, reply } from "../shared/http";
import { isCategory, productSk, sellerPk } from "../shared/products";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// Protected route: POST /products (only sellers)
export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  // The Cognito Authorizer checked WHO the user is; here we check WHAT they can do
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("seller")) {
    return reply(403, { error: "Only sellers can create products" });
  }

  const body = parseBody(event.body);
  if (!body) return reply(400, { error: "Invalid JSON" });

  // Never trust the body: validate every field
  const { name, description = "", priceCents, category } = body;
  if (typeof name !== "string" || name.trim().length < 2 || name.length > 100) {
    return reply(400, { error: "name must have 2 to 100 characters" });
  }
  if (typeof description !== "string" || description.length > 1000) {
    return reply(400, { error: "description must have up to 1000 characters" });
  }
  // Money is always an integer in cents: 0.1 + 0.2 !== 0.3 in JavaScript
  if (!Number.isInteger(priceCents) || (priceCents as number) <= 0) {
    return reply(400, { error: "priceCents must be a positive integer" });
  }
  if (!isCategory(category)) {
    return reply(400, { error: "Unknown category" });
  }

  // The seller comes from the token, never from the body
  const sellerId = String(claims.sub);
  const productId = randomUUID();
  const product = {
    productId,
    sellerId,
    name: name.trim(),
    description,
    priceCents,
    category, // also the key of the CategoryIndex
    createdAt: new Date().toISOString(),
  };

  await db.send(
    new PutCommand({
      TableName: process.env.TABLE_NAME!,
      Item: { PK: sellerPk(sellerId), SK: productSk(productId), ...product },
    }),
  );

  return reply(201, product);
};
