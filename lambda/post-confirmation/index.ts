import type { PostConfirmationTriggerHandler } from "aws-lambda";
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { SNSClient, SubscribeCommand } from "@aws-sdk/client-sns";

// Created outside the handler: the clients are reused across warm invocations
const cognito = new CognitoIdentityProviderClient({});
const sns = new SNSClient({});

const ALLOWED_GROUPS = ["customer", "seller"];
const DEFAULT_GROUP = "customer";

export const handler: PostConfirmationTriggerHandler = async (event) => {
  // Only act on a newly confirmed sign-up (not on password recovery, for example)
  if (event.triggerSource !== "PostConfirmation_ConfirmSignUp") {
    return event;
  }

  const chosenRole = event.request.userAttributes["custom:role"];

  // Allow-list: nobody can pick "admin" or any other group by tampering with the API
  const group = ALLOWED_GROUPS.includes(chosenRole) ? chosenRole : DEFAULT_GROUP;

  await cognito.send(
    new AdminAddUserToGroupCommand({
      UserPoolId: event.userPoolId,
      Username: event.userName,
      GroupName: group,
    }),
  );

  console.log(`User ${event.userName} added to group "${group}"`);

  // Phase 4.3: customers get the "order approved" e-mails. The filter policy makes SNS
  // deliver only messages tagged with this user's id: without it, every customer
  // would receive everyone's orders. AWS first e-mails a "Subscription Confirmation"
  // link: nothing is delivered until the customer clicks it.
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
      // The account is already confirmed and in its group: a notification problem
      // must not break the sign-up, so it is only logged
      console.error(`Could not subscribe user ${event.userName} to order notifications`, error);
    }
  }

  return event; // Cognito requires the event to be returned
};
