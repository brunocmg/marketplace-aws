import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { parseBody, readGroups, reply } from "../shared/http";
import { ID_PATTERN, productSk, sellerPk } from "../shared/products";

// Created outside the handler: the clients are reused across warm invocations
const s3 = new S3Client({});
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_SIZE = 2 * 1024 * 1024; // 2 MB
const URL_LIFETIME_SECONDS = 300; // 5 minutes

// Protected route: POST /products/{productId}/image (only sellers)
export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  // The Cognito Authorizer has already checked the token; the claims come from it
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

  // The seller id comes from the token, never from the body:
  // each seller can only write inside their own folder
  const sellerId = String(claims.sub);
  const key = `products/${sellerId}/${productId}/${randomUUID()}.${ALLOWED_TYPES[contentType]}`;

  // Links the photo to the product, so the showcase knows which one to show.
  // The key is the seller's own drawer: the condition fails if the product does not
  // exist OR belongs to someone else (404 either way, so nobody learns which ids exist).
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

  // The "locker code": valid for one file, for a few minutes, with rules S3 enforces
  const upload = await createPresignedPost(s3, {
    Bucket: process.env.BUCKET_NAME!,
    Key: key,
    Conditions: [
      ["content-length-range", 1, MAX_SIZE], // S3 refuses anything above 2 MB
      ["eq", "$Content-Type", contentType], // and anything that is not the declared image type
    ],
    Fields: { "Content-Type": contentType },
    Expires: URL_LIFETIME_SECONDS,
  });

  return reply(200, { url: upload.url, fields: upload.fields, key });
};
