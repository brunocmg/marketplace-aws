import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

export class Notifications extends Construct {
  public readonly orderApprovedTopic: sns.Topic;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.orderApprovedTopic = new sns.Topic(this, "OrderApprovedTopic", {
      topicName: "marketplace-order-approved",
      displayName: "Marketplace",
    });
  }
}
