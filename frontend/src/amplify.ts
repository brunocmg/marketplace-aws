import { Amplify } from "aws-amplify";

// Values come from the CDK outputs (UserPoolId and UserPoolClientId),
// written in frontend/.env.local (see .env.example). They are not secrets,
// but they identify the AWS account, so they stay out of Git.
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_USER_POOL_ID,
      userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
    },
  },
});
