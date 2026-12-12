import type { SQSHandler } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { orderSk, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sns = new SNSClient({});

// Same format as the site (frontend/src/api.ts)
const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// How long the fake payment "takes": keeps PENDING visible for a moment on "My orders"
const SIMULATED_PAYMENT_MS = 3000;

// Queue consumer (Phase 4.2): AWS reads the orders queue (event source mapping)
// and calls this Lambda with one "order created" message at a time.
// The "cook": takes the note from the rail, "charges" the order, marks it APPROVED
// and announces it on the SNS topic (Phase 4.3).
// Returning normally = AWS deletes the message. Throwing = the message goes back to
// the queue and is retried; after 3 failed receives, SQS moves it to the DLQ.
export const handler: SQSHandler = async (event) => {
  for (const record of event.Records) {
    // A message that is not valid JSON, or lacks the keys, throws: retries, then DLQ
    const { orderId, userId, totalCents } = JSON.parse(record.body) as {
      orderId?: unknown;
      userId?: unknown;
      totalCents?: unknown;
    };
    if (typeof orderId !== "string" || typeof userId !== "string" || typeof totalCents !== "number") {
      throw new Error(`Invalid order message: ${record.messageId}`);
    }

    // Simulated payment: there is no real charge, every order is approved
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_PAYMENT_MS));

    // SQS delivers "at least once": the same message may arrive twice.
    // The condition only approves a PENDING order, so a repeat changes nothing (idempotent).
    try {
      await db.send(
        new UpdateCommand({
          TableName: process.env.TABLE_NAME!,
          Key: { PK: userPk(userId), SK: orderSk(orderId) },
          UpdateExpression: "SET #status = :approved",
          ConditionExpression: "#status = :pending",
          ExpressionAttributeNames: { "#status": "status" }, // "status" is a reserved word
          ExpressionAttributeValues: { ":approved": "APPROVED", ":pending": "PENDING" },
        }),
      );
      console.log(`Order ${orderId} approved`);
    } catch (error) {
      // Already approved (repeated message) or no such order: nothing to do, no retry
      if ((error as Error).name === "ConditionalCheckFailedException") {
        console.log(`Order ${orderId} skipped: not PENDING or not found`);
        continue;
      }
      throw error; // anything else (e.g. throttling): retry later
    }

    // Phase 4.3: tells the customer. The userId attribute is what the subscription's
    // filter policy matches, so only the order's owner gets the e-mail.
    // Known limit: if this call fails, the retry finds the order already APPROVED and
    // skips it, so the e-mail is lost (at most once: never a duplicate e-mail).
    const shortId = orderId.slice(0, 8); // a full UUID is too long for a human
    await sns.send(
      new PublishCommand({
        TopicArn: process.env.ORDER_APPROVED_TOPIC_ARN!,
        Subject: `Your order #${shortId} was approved!`,
        Message:
          `Hi! Your order #${shortId} was approved.\n` +
          `Total: ${formatPrice(totalCents)}\n\n` +
          `You can follow it on "My orders". Thank you for shopping with us!`,
        MessageAttributes: { userId: { DataType: "String", StringValue: userId } },
      }),
    );
    console.log(`Order ${orderId} notification published`);
  }
};
