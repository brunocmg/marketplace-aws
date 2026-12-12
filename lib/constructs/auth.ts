import * as cdk from "aws-cdk-lib/core";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as iam from "aws-cdk-lib/aws-iam";
import * as sns from "aws-cdk-lib/aws-sns";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface AuthProps {
  orderApprovedTopic: sns.ITopic; // Phase 4.3: customers are subscribed at sign-up
}

export class Auth extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly postConfirmationFunction: lambda.IFunction; // Phase 5.3: shown on the dashboard

  constructor(scope: Construct, id: string, props: AuthProps) {
    super(scope, id);

    const postConfirmation = new NodejsFunction(this, "PostConfirmation", {
      entry: path.join(__dirname, "../../lambda/post-confirmation/index.ts"),
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: { ORDER_APPROVED_TOPIC_ARN: props.orderApprovedTopic.topicArn },
    });
    this.postConfirmationFunction = postConfirmation;

    // Phase 4.3: can subscribe e-mails to this one topic, nothing else
    postConfirmation.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["sns:Subscribe"],
        resources: [props.orderApprovedTopic.topicArn],
      }),
    );

    this.userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: "marketplace-users",
      selfSignUpEnabled: true, // Anyone can sign up freely
      signInAliases: { email: true }, // The e-mail is the login
      autoVerify: { email: true }, // Cognito e-mails a code to confirm the address
      removalPolicy: cdk.RemovalPolicy.DESTROY, // Lets `cdk destroy` delete it (learning project only!)

      customAttributes: {
        role: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 20,
          mutable: false, // cannot be changed after sign-up
        }),
      },

      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },

      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
    });

    // Tells Cognito to call the Lambda after the user confirms the e-mail
    this.userPool.addTrigger(cognito.UserPoolOperation.POST_CONFIRMATION, postConfirmation);

    postConfirmation.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:AdminAddUserToGroup"], // Only this exact action
        resources: [
          cdk.Stack.of(this).formatArn({
            service: "cognito-idp",
            resource: "userpool",
            resourceName: "*", // Any user pool in this account/region (avoids a circular dependency)
          }),
        ],
      }),
    );

    this.userPoolClient = this.userPool.addClient("AppClient", {
      userPoolClientName: "marketplace-frontend",
      generateSecret: false, // The site runs in the browser: a secret cannot be hidden
      authFlows: { userSrp: true }, // SRP: the password never travels over the network in plain text
      preventUserExistenceErrors: true, // Does not reveal whether an e-mail is registered (prevents enumeration)

      readAttributes: new cognito.ClientAttributes()
        .withStandardAttributes({ email: true, emailVerified: true })
        .withCustomAttributes("role"),

      writeAttributes: new cognito.ClientAttributes()
        .withStandardAttributes({ email: true })
        .withCustomAttributes("role"),
    });

    new cognito.CfnUserPoolGroup(this, "CustomerGroup", {
      userPoolId: this.userPool.userPoolId,
      groupName: "customer",
      description: "Marketplace buyers",
    });

    new cognito.CfnUserPoolGroup(this, "SellerGroup", {
      userPoolId: this.userPool.userPoolId,
      groupName: "seller",
      description: "Sellers who list products",
    });
  }
}
