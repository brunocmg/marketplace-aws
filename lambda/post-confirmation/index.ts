import type { PostConfirmationTriggerHandler } from "aws-lambda";
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} from "@aws-sdk/client-cognito-identity-provider";

// Created outside the handler: the client is reused across warm invocations
const cognito = new CognitoIdentityProviderClient({});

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

  return event; // Cognito requires the event to be returned
};
