import { Duration } from "aws-cdk-lib";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";

// After this many failed receives, SQS moves the message to the DLQ.
const MAX_RECEIVE_COUNT = 3;

// The "order rail" of the kitchen: the orders Lambda hangs an "order created"
// message here and answers the customer right away. The consumer (payment
// simulation, Phase 4.2) lives in payment.ts.
// SQS is in the always free tier: 1 million requests per month.
export class OrdersQueue extends Construct {
  public readonly queue: sqs.Queue;
  public readonly deadLetterQueue: sqs.Queue;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // The "manager's folder": messages that failed MAX_RECEIVE_COUNT times
    // stop retrying and wait here to be analyzed, instead of looping forever.
    this.deadLetterQueue = new sqs.Queue(this, "DeadLetterQueue", {
      queueName: "marketplace-orders-dlq",
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      retentionPeriod: Duration.days(14), // the maximum, to leave time to analyze
    });

    this.queue = new sqs.Queue(this, "Queue", {
      queueName: "marketplace-orders",
      encryption: sqs.QueueEncryption.SQS_MANAGED, // free encryption, no KMS key of our own
      // While the payment Lambda works, the message is hidden from other readers.
      // AWS recommends 6x the consumer's timeout (10 s), so it is never handed out twice mid-work.
      visibilityTimeout: Duration.seconds(60),
      deadLetterQueue: {
        queue: this.deadLetterQueue,
        maxReceiveCount: MAX_RECEIVE_COUNT,
      },
    });
  }
}
