import * as cdk from "aws-cdk-lib/core";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sns from "aws-cdk-lib/aws-sns";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface PaymentProps {
  table: dynamodb.ITable;
  ordersQueue: sqs.IQueue;
  orderApprovedTopic: sns.ITopic;
}

// Phase 4.2: the queue consumer that simulates the payment and approves the order.
// Phase 4.3: the same Lambda announces the approval on the SNS topic.
export class Payment extends Construct {
  public readonly processPaymentFunction: lambda.IFunction; // also shown on the dashboard (Phase 5.3)

  constructor(scope: Construct, id: string, props: PaymentProps) {
    super(scope, id);

    const processPayment = new NodejsFunction(this, "ProcessPayment", {
      entry: path.join(__dirname, "../../lambda/process-payment/index.ts"),
      runtime: lambda.Runtime.NODEJS_22_X,
      // Must stay well below the queue's visibility timeout (see queue.ts)
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: {
        TABLE_NAME: props.table.tableName,
        ORDER_APPROVED_TOPIC_ARN: props.orderApprovedTopic.topicArn,
      },
    });
    props.table.grant(processPayment, "dynamodb:UpdateItem"); // only changes the order status
    props.orderApprovedTopic.grantPublish(processPayment); // can announce, cannot subscribe anyone

    // Event source mapping: AWS polls the queue and calls the Lambda.
    // One message per call: a failure retries (and, after 3 tries, dead-letters) only that order.
    // Also grants the Lambda permission to read and delete messages from the queue.
    processPayment.addEventSource(new SqsEventSource(props.ordersQueue, { batchSize: 1 }));

    this.processPaymentFunction = processPayment;
  }
}
