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

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("customer")) {
    return reply(403, { error: "Only customers can place orders" });
  }

  const tableName = process.env.TABLE_NAME!;
  const userId = String(claims.sub);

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

  const { Responses, UnprocessedKeys } = await db.send(
    new BatchGetCommand({
      RequestItems: {
        [tableName]: {
          Keys: cart.map((line) => ({ PK: sellerPk(line.sellerId), SK: productSk(line.productId) })),
        },
      },
    }),
  );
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
      priceCents: product.priceCents,
      quantity: line.quantity,
    };
  });
  const totalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);

  const order = {
    orderId: randomUUID(),
    userId,
    status: "PENDING",
    items,
    totalCents,
    createdAt: new Date().toISOString(),
  };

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

  await sqs.send(
    new SendMessageCommand({
      QueueUrl: process.env.QUEUE_URL!,
      MessageBody: JSON.stringify({ orderId: order.orderId, userId, totalCents }),
    }),
  );

  return reply(201, order);
};
