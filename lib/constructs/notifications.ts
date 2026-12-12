import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

// Phase 4.3: the "loudspeaker". The payment Lambda announces each approved order once,
// and SNS e-mails it to the subscribers whose filter matches.
// Customers are subscribed at sign-up (post-confirmation Lambda) with the filter
// { userId: [<their sub>] }, so each one only gets their own orders.
// SNS free tier: 1,000 e-mail deliveries per month; filter policies are free.
export class Notifications extends Construct {
  public readonly orderApprovedTopic: sns.Topic;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.orderApprovedTopic = new sns.Topic(this, "OrderApprovedTopic", {
      topicName: "marketplace-order-approved",
      displayName: "Marketplace", // shown as the sender name in the e-mails
    });
  }
}
