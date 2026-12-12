import * as cdk from "aws-cdk-lib/core";
import * as apigw from "aws-cdk-lib/aws-apigatewayv2";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface ApiProps {
  userPool: cognito.IUserPool;
  userPoolClient: cognito.IUserPoolClient;
  table: dynamodb.ITable;
  imageUploadFunction: lambda.IFunction;
}

export class Api extends Construct {
  public readonly url: string;

  constructor(scope: Construct, id: string, props: ApiProps) {
    super(scope, id);

    const productFunction = (name: string, folder: string) =>
      new NodejsFunction(this, name, {
        entry: path.join(__dirname, `../../lambda/${folder}/index.ts`),
        runtime: lambda.Runtime.NODEJS_22_X,
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
        environment: { TABLE_NAME: props.table.tableName },
      });

    // One Lambda per job, each with only the permission it needs (least privilege)
    const listProducts = productFunction("ListProducts", "list-products");
    props.table.grant(listProducts, "dynamodb:Query", "dynamodb:Scan"); // read only (table and its index)

    const createProduct = productFunction("CreateProduct", "create-product");
    props.table.grant(createProduct, "dynamodb:PutItem"); // write one item, nothing else

    // HTTP API: the "building lobby". Simpler and cheaper than the REST API
    const httpApi = new apigw.HttpApi(this, "HttpApi", {
      apiName: "marketplace-api",
      createDefaultStage: false, // created below, with throttling
      // The site (CloudFront domain) calls the API (another domain): the browser needs CORS.
      // Any origin is fine: access is controlled by the Authorization header, not by cookies.
      corsPreflight: {
        allowOrigins: ["*"],
        allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST],
        allowHeaders: ["authorization", "content-type"],
        maxAge: cdk.Duration.hours(1),
      },
    });

    const stage = new apigw.HttpStage(this, "DefaultStage", {
      httpApi,
      stageName: "$default",
      autoDeploy: true,
      // The HTTP API is paid per request: caps the damage (and the bill) if someone hammers it
      throttle: { rateLimit: 10, burstLimit: 20 },
    });
    this.url = stage.url;

    // The "security guard": checks the Cognito token (JWT) before calling any Lambda.
    // No valid token = 401 at the door, without spending a Lambda invocation.
    const authorizer = new HttpUserPoolAuthorizer("CognitoAuthorizer", props.userPool, {
      userPoolClients: [props.userPoolClient],
    });

    // Public: the showcase opens without login
    httpApi.addRoutes({
      path: "/products",
      methods: [apigw.HttpMethod.GET],
      integration: new HttpLambdaIntegration("ListProductsIntegration", listProducts),
    });

    // Protected: need a valid token (the Lambdas then check the seller group)
    httpApi.addRoutes({
      path: "/products",
      methods: [apigw.HttpMethod.POST],
      integration: new HttpLambdaIntegration("CreateProductIntegration", createProduct),
      authorizer,
    });

    httpApi.addRoutes({
      path: "/products/{productId}/image",
      methods: [apigw.HttpMethod.POST],
      integration: new HttpLambdaIntegration("ImageUploadIntegration", props.imageUploadFunction),
      authorizer,
    });
  }
}
