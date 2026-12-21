import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { parseBody, readGroups, reply } from "../shared/http";
import { ID_PATTERN, productSk, sellerPk } from "../shared/products";

const s3 = new S3Client({});
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_SIZE = 2 * 1024 * 1024;
const URL_LIFETIME_SECONDS = 300;

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("seller")) {
    return reply(403, { error: "Only sellers can upload images" });
  }

  const productId = event.pathParameters?.productId;
  if (!productId || !ID_PATTERN.test(productId)) {
    return reply(400, { error: "Invalid productId" });
  }

  const body = parseBody(event.body);
  const contentType = body?.contentType;
  if (typeof contentType !== "string" || !ALLOWED_TYPES[contentType]) {
    return reply(400, { error: "Use JPEG, PNG or WebP" });
  }

  const sellerId = String(claims.sub);
  const key = `products/${sellerId}/${productId}/${randomUUID()}.${ALLOWED_TYPES[contentType]}`;

  try {
    await db.send(
      new UpdateCommand({
        TableName: process.env.TABLE_NAME!,
        Key: { PK: sellerPk(sellerId), SK: productSk(productId) },
        UpdateExpression: "SET imageKey = :key",
        ConditionExpression: "attribute_exists(PK)",
        ExpressionAttributeValues: { ":key": key },
      }),
    );
  } catch (error) {
    if ((error as Error).name === "ConditionalCheckFailedException") {
      return reply(404, { error: "Product not found" });
    }
    throw error;
  }

  const upload = await createPresignedPost(s3, {
    Bucket: process.env.BUCKET_NAME!,
    Key: key,
    Conditions: [
      ["content-length-range", 1, MAX_SIZE],
      ["eq", "$Content-Type", contentType],
    ],
    Fields: { "Content-Type": contentType },
    Expires: URL_LIFETIME_SECONDS,
  });

  return reply(200, { url: upload.url, fields: upload.fields, key });
};
