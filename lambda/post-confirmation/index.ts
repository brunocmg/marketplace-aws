import type { PostConfirmationTriggerHandler } from "aws-lambda";
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { SNSClient, SubscribeCommand } from "@aws-sdk/client-sns";

const cognito = new CognitoIdentityProviderClient({});
const sns = new SNSClient({});

const ALLOWED_GROUPS = ["customer", "seller"];
const DEFAULT_GROUP = "customer";

export const handler: PostConfirmationTriggerHandler = async (event) => {
  if (event.triggerSource !== "PostConfirmation_ConfirmSignUp") {
    return event;
  }

  const chosenRole = event.request.userAttributes["custom:role"];

  const group = ALLOWED_GROUPS.includes(chosenRole) ? chosenRole : DEFAULT_GROUP;

  await cognito.send(
    new AdminAddUserToGroupCommand({
      UserPoolId: event.userPoolId,
      Username: event.userName,
      GroupName: group,
    }),
  );

  console.log(`User ${event.userName} added to group "${group}"`);

  if (group === "customer") {
    try {
      await sns.send(
        new SubscribeCommand({
          TopicArn: process.env.ORDER_APPROVED_TOPIC_ARN!,
          Protocol: "email",
          Endpoint: event.request.userAttributes.email,
          Attributes: { FilterPolicy: JSON.stringify({ userId: [event.request.userAttributes.sub] }) },
        }),
      );
      console.log(`User ${event.userName} subscribed to order notifications`);
    } catch (error) {
      console.error(`Could not subscribe user ${event.userName} to order notifications`, error);
    }
  }

  return event;
};
