import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";

// Created outside the handler: the client is reused across warm invocations
const s3 = new S3Client({});

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_SIZE = 2 * 1024 * 1024; // 2 MB
const URL_LIFETIME_SECONDS = 300; // 5 minutes

const reply = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

// The HTTP API sends the groups as text ("[seller]") instead of a list
function readGroups(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string") return [];
  return value.replace(/^\[|\]$/g, "").split(/[\s,]+/).filter(Boolean);
}

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  // The Cognito Authorizer (Phase 2.3) has already checked the token; the claims come from it
  const claims = event.requestContext.authorizer.jwt.claims;
  if (!readGroups(claims["cognito:groups"]).includes("seller")) {
    return reply(403, { error: "Only sellers can upload images" });
  }

  let body: { productId?: unknown; contentType?: unknown };
  try {
    body = JSON.parse(event.body ?? "{}");
  } catch {
    return reply(400, { error: "Invalid JSON" });
  }

  const { productId, contentType } = body;
  if (typeof productId !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(productId)) {
    return reply(400, { error: "Invalid productId" });
  }
  if (typeof contentType !== "string" || !ALLOWED_TYPES[contentType]) {
    return reply(400, { error: "Use JPEG, PNG or WebP" });
  }

  // The seller id comes from the token, never from the body:
  // each seller can only write inside their own folder
  const sellerId = String(claims.sub);
  const key = `products/${sellerId}/${productId}/${randomUUID()}.${ALLOWED_TYPES[contentType]}`;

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
