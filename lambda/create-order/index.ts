import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchGetCommand,
  DynamoDBDocumentClient,
  QueryCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { readGroups, reply } from "../shared/http";
import { productSk, sellerPk } from "../shared/products";
import { CART_PREFIX, MAX_CART_LINES, orderSk, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sqs = new SQSClient({});

// Protected route: POST /orders (only customers). Checkout: turns the cart into an order.
// The "waiter": writes the order as PENDING, hangs it on the queue and answers right away.
// Payment happens later, in Phase 4, without making the customer wait.
export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers can place orders" });
  }

  const tableName = process.env.TABLE_NAME!;
  const userId = String(claims.sub);

  // 1. Reads the cart. ConsistentRead: sees the item the user added a second ago
  const { Items: cart = [] } = await db.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :cart)",
      ExpressionAttributeValues: { ":pk": userPk(userId), ":cart": CART_PREFIX },
      ConsistentRead: true,
    }),
  );
  if (cart.length === 0) return reply(400, { error: "The cart is empty" });
  if (cart.length > MAX_CART_LINES) {
    return reply(400, { error: `The cart holds up to ${MAX_CART_LINES} different products` });
  }

  // 2. Reads the CURRENT products in one call: the price copied into the cart
  //    (or sent by the browser) is never trusted
  const { Responses, UnprocessedKeys } = await db.send(
    new BatchGetCommand({
      RequestItems: {
        [tableName]: {
          Keys: cart.map((line) => ({ PK: sellerPk(line.sellerId), SK: productSk(line.productId) })),
        },
      },
    }),
  );
  // With low provisioned capacity, DynamoDB may leave part of the batch for later
  if (UnprocessedKeys?.[tableName]) {
    return reply(503, { error: "Busy, please try again" });
  }
  const products = new Map((Responses?.[tableName] ?? []).map((p) => [p.productId as string, p]));

  const missing = cart.filter((line) => !products.has(line.productId)).map((line) => line.productId);
  if (missing.length > 0) {
    return reply(409, { error: "Some products are no longer available", productIds: missing });
  }

  const items = cart.map((line) => {
    const product = products.get(line.productId)!;
    return {
      productId: line.productId,
      sellerId: line.sellerId,
      name: product.name,
      priceCents: product.priceCents, // current price, in cents (always an integer)
      quantity: line.quantity,
    };
  });
  const totalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);

  const order = {
    orderId: randomUUID(),
    userId,
    status: "PENDING", // key of the StatusIndex; Phase 4 changes it to APPROVED
    items,
    totalCents,
    createdAt: new Date().toISOString(), // sort key of the StatusIndex
  };

  // 3. All or nothing: writes the order AND empties the cart in one transaction.
  //    Each delete checks that the line still has the quantity we read: if the cart
  //    changed in the meantime (or a double click already placed the order), it all fails.
  try {
    await db.send(
      new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: tableName, Item: { PK: userPk(userId), SK: orderSk(order.orderId), ...order } } },
          ...cart.map((line) => ({
            Delete: {
              TableName: tableName,
              Key: { PK: line.PK, SK: line.SK },
              ConditionExpression: "quantity = :quantity",
              ExpressionAttributeValues: { ":quantity": line.quantity },
            },
          })),
        ],
      }),
    );
  } catch (error) {
    if ((error as Error).name === "TransactionCanceledException") {
      return reply(409, { error: "The cart changed, please review it and try again" });
    }
    throw error;
  }

  // 4. Hangs the "order created" note on the rail. Only the keys the payment Lambda
  //    needs to find the order (the order itself lives in the table).
  // Known limit: if this call fails, the order stays PENDING with no message.
  // In production: DynamoDB Streams or the "outbox" pattern.
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: process.env.QUEUE_URL!,
      MessageBody: JSON.stringify({ orderId: order.orderId, userId, totalCents }),
    }),
  );

  // 5. Answers right away: 201 "created", still PENDING
  return reply(201, order);
};
