import * as cdk from "aws-cdk-lib/core";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as iam from "aws-cdk-lib/aws-iam";
import * as sns from "aws-cdk-lib/aws-sns";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface AuthProps {
  orderApprovedTopic: sns.ITopic;
}

export class Auth extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly postConfirmationFunction: lambda.IFunction;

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

    postConfirmation.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["sns:Subscribe"],
        resources: [props.orderApprovedTopic.topicArn],
      }),
    );

    this.userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: "marketplace-users",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      removalPolicy: cdk.RemovalPolicy.DESTROY,

      customAttributes: {
        role: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 20,
          mutable: false,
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

    this.userPool.addTrigger(cognito.UserPoolOperation.POST_CONFIRMATION, postConfirmation);

    postConfirmation.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:AdminAddUserToGroup"],
        resources: [
          cdk.Stack.of(this).formatArn({
            service: "cognito-idp",
            resource: "userpool",
            resourceName: "*",
          }),
        ],
      }),
    );

    this.userPoolClient = this.userPool.addClient("AppClient", {
      userPoolClientName: "marketplace-frontend",
      generateSecret: false,
      authFlows: { userSrp: true },
      preventUserExistenceErrors: true,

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
