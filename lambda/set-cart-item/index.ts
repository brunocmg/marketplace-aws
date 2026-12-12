import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { parseBody, readGroups, reply } from "../shared/http";
import { ID_PATTERN, productSk, sellerPk } from "../shared/products";
import { CART_PREFIX, MAX_CART_LINES, MAX_QUANTITY, cartSk, toCartItem, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// Protected route: PUT /cart/{productId} with { sellerId, quantity } (only customers).
// PUT = "set": adds the product or replaces its quantity, so repeating it is harmless.
export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers have a cart" });
  }

  const productId = event.pathParameters?.productId;
  if (!productId || !ID_PATTERN.test(productId)) {
    return reply(400, { error: "Invalid productId" });
  }

  const body = parseBody(event.body);
  if (!body) return reply(400, { error: "Invalid JSON" });

  // The product key needs the seller: the site already has it from the showcase
  const { sellerId, quantity } = body;
  if (typeof sellerId !== "string" || !ID_PATTERN.test(sellerId)) {
    return reply(400, { error: "Invalid sellerId" });
  }
  if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > MAX_QUANTITY) {
    return reply(400, { error: `quantity must be an integer from 1 to ${MAX_QUANTITY}` });
  }

  const tableName = process.env.TABLE_NAME!;
  const userId = String(claims.sub);

  // The product must exist: never trust ids that come from the browser
  const { Item: product } = await db.send(
    new GetCommand({ TableName: tableName, Key: { PK: sellerPk(sellerId), SK: productSk(productId) } }),
  );
  if (!product) return reply(404, { error: "Product not found" });

  // Caps the number of different products, so checkout fits in one transaction.
  // Reads only the keys (SK) of the user's cart lines: cheap.
  const { Items: lines = [] } = await db.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :cart)",
      ExpressionAttributeValues: { ":pk": userPk(userId), ":cart": CART_PREFIX },
      ProjectionExpression: "SK",
    }),
  );
  const alreadyInCart = lines.some((line) => line.SK === cartSk(productId));
  if (!alreadyInCart && lines.length >= MAX_CART_LINES) {
    return reply(400, { error: `The cart holds up to ${MAX_CART_LINES} different products` });
  }

  // A copy of name, price and photo, so the cart opens without reading every product.
  // It is only for display: checkout uses the CURRENT price of each product.
  const cartItem = {
    productId,
    sellerId,
    name: product.name,
    priceCents: product.priceCents,
    ...(product.imageKey ? { imageKey: product.imageKey } : {}),
    quantity,
  };

  await db.send(
    new PutCommand({
      TableName: tableName,
      Item: { PK: userPk(userId), SK: cartSk(productId), ...cartItem },
    }),
  );

  return reply(200, toCartItem(cartItem));
};
