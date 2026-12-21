import type { SQSHandler } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { orderSk, userPk } from "../shared/orders";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sns = new SNSClient({});

const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const SIMULATED_PAYMENT_MS = 3000;

export const handler: SQSHandler = async (event) => {
  for (const record of event.Records) {
    const { orderId, userId, totalCents } = JSON.parse(record.body) as {
      orderId?: unknown;
      userId?: unknown;
      totalCents?: unknown;
    };
    if (typeof orderId !== "string" || typeof userId !== "string" || typeof totalCents !== "number") {
      throw new Error(`Invalid order message: ${record.messageId}`);
    }

    await new Promise((resolve) => setTimeout(resolve, SIMULATED_PAYMENT_MS));

    try {
      await db.send(
        new UpdateCommand({
          TableName: process.env.TABLE_NAME!,
          Key: { PK: userPk(userId), SK: orderSk(orderId) },
          UpdateExpression: "SET #status = :approved",
          ConditionExpression: "#status = :pending",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":approved": "APPROVED", ":pending": "PENDING" },
        }),
      );
      console.log(`Order ${orderId} approved`);
    } catch (error) {
      if ((error as Error).name === "ConditionalCheckFailedException") {
        console.log(`Order ${orderId} skipped: not PENDING or not found`);
        continue;
      }
      throw error;
    }

    const shortId = orderId.slice(0, 8);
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
