import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";

// The "order rail" of the kitchen: the orders Lambda hangs an "order created"
// message here and answers the customer right away. Phase 4 adds the consumer
// (payment simulation) and the dead-letter queue (DLQ).
// SQS is in the always free tier: 1 million requests per month.
export class OrdersQueue extends Construct {
  public readonly queue: sqs.Queue;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.queue = new sqs.Queue(this, "Queue", {
      queueName: "marketplace-orders",
      encryption: sqs.QueueEncryption.SQS_MANAGED, // free encryption, no KMS key of our own
    });
  }
}
