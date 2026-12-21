import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { reply } from "../shared/http";
import { ID_PATTERN, PRODUCT_PREFIX, isCategory, sellerPk, toProduct } from "../shared/products";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const PAGE_SIZE = 20;

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const { category, sellerId, cursor } = event.queryStringParameters ?? {};

  if (category !== undefined && !isCategory(category)) {
    return reply(400, { error: "Unknown category" });
  }
  if (sellerId !== undefined && !ID_PATTERN.test(sellerId)) {
    return reply(400, { error: "Invalid sellerId" });
  }

  let startKey: Record<string, unknown> | undefined;
  if (cursor) {
    try {
      startKey = JSON.parse(Buffer.from(cursor, "base64url").toString());
    } catch {
      return reply(400, { error: "Invalid cursor" });
    }
  }

  const tableName = process.env.TABLE_NAME!;
  const page = { TableName: tableName, Limit: PAGE_SIZE, ExclusiveStartKey: startKey };

  let command;
  if (sellerId) {
    command = new QueryCommand({
      ...page,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
      ...(category && { FilterExpression: "category = :category" }),
      ExpressionAttributeValues: {
        ":pk": sellerPk(sellerId),
        ":prefix": PRODUCT_PREFIX,
        ...(category && { ":category": category }),
      },
    });
  } else if (category) {
    command = new QueryCommand({
      ...page,
      IndexName: "CategoryIndex",
      KeyConditionExpression: "category = :category",
      ExpressionAttributeValues: { ":category": category },
    });
  } else {
    command = new ScanCommand({
      ...page,
      FilterExpression: "begins_with(SK, :prefix)",
      ExpressionAttributeValues: { ":prefix": PRODUCT_PREFIX },
    });
  }

  try {
    const result = await db.send(command);
    return reply(200, {
      products: (result.Items ?? []).map(toProduct),
      nextCursor: result.LastEvaluatedKey
        ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString("base64url")
        : null,
    });
  } catch (error) {
    if ((error as Error).name === "ValidationException") {
      return reply(400, { error: "Invalid cursor" });
    }
    throw error;
  }
};
