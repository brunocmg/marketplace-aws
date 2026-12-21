import * as cdk from "aws-cdk-lib/core";
import * as apigw from "aws-cdk-lib/aws-apigatewayv2";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sqs from "aws-cdk-lib/aws-sqs";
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
  ordersQueue: sqs.IQueue;
  distribution: cloudfront.Distribution;
}

export class Api extends Construct {
  public readonly url: string;
  public readonly functions: lambda.IFunction[] = [];

  constructor(scope: Construct, id: string, props: ApiProps) {
    super(scope, id);

    const apiFunction = (name: string, folder: string, environment: Record<string, string> = {}) => {
      const fn = new NodejsFunction(this, name, {
        entry: path.join(__dirname, `../../lambda/${folder}/index.ts`),
        runtime: lambda.Runtime.NODEJS_22_X,
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
        environment: { TABLE_NAME: props.table.tableName, ...environment },
      });
      this.functions.push(fn);
      return fn;
    };

    const listProducts = apiFunction("ListProducts", "list-products");
    props.table.grant(listProducts, "dynamodb:Query", "dynamodb:Scan");

    const createProduct = apiFunction("CreateProduct", "create-product");
    props.table.grant(createProduct, "dynamodb:PutItem");

    const getCart = apiFunction("GetCart", "get-cart");
    props.table.grant(getCart, "dynamodb:Query");

    const setCartItem = apiFunction("SetCartItem", "set-cart-item");
    props.table.grant(setCartItem, "dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem");

    const removeCartItem = apiFunction("RemoveCartItem", "remove-cart-item");
    props.table.grant(removeCartItem, "dynamodb:DeleteItem");

    const createOrder = apiFunction("CreateOrder", "create-order", {
      QUEUE_URL: props.ordersQueue.queueUrl,
    });
    props.table.grant(
      createOrder,
      "dynamodb:Query",
      "dynamodb:BatchGetItem",
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    );
    props.ordersQueue.grantSendMessages(createOrder);

    const listOrders = apiFunction("ListOrders", "list-orders");
    props.table.grant(listOrders, "dynamodb:Query");

    const httpApi = new apigw.HttpApi(this, "HttpApi", {
      apiName: "marketplace-api",
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: ["*"],
        allowMethods: [
          apigw.CorsHttpMethod.GET,
          apigw.CorsHttpMethod.POST,
          apigw.CorsHttpMethod.PUT,
          apigw.CorsHttpMethod.DELETE,
        ],
        allowHeaders: ["authorization", "content-type"],
        maxAge: cdk.Duration.hours(1),
      },
    });

    const stage = new apigw.HttpStage(this, "ApiStage", {
      httpApi,
      stageName: "api",
      autoDeploy: true,
      throttle: { rateLimit: 10, burstLimit: 20 },
    });
    this.url = stage.url;

    const apiDomain = `${httpApi.apiId}.execute-api.${cdk.Stack.of(this).region}.${cdk.Stack.of(this).urlSuffix}`;
    props.distribution.addBehavior("api/*", new origins.HttpOrigin(apiDomain), {
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    });

    const authorizer = new HttpUserPoolAuthorizer("CognitoAuthorizer", props.userPool, {
      userPoolClients: [props.userPoolClient],
    });

    httpApi.addRoutes({
      path: "/products",
      methods: [apigw.HttpMethod.GET],
      integration: new HttpLambdaIntegration("ListProductsIntegration", listProducts),
    });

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

    httpApi.addRoutes({
      path: "/cart",
      methods: [apigw.HttpMethod.GET],
      integration: new HttpLambdaIntegration("GetCartIntegration", getCart),
      authorizer,
    });

    httpApi.addRoutes({
      path: "/cart/{productId}",
      methods: [apigw.HttpMethod.PUT],
      integration: new HttpLambdaIntegration("SetCartItemIntegration", setCartItem),
      authorizer,
    });

    httpApi.addRoutes({
      path: "/cart/{productId}",
      methods: [apigw.HttpMethod.DELETE],
      integration: new HttpLambdaIntegration("RemoveCartItemIntegration", removeCartItem),
      authorizer,
    });

    httpApi.addRoutes({
      path: "/orders",
      methods: [apigw.HttpMethod.POST],
      integration: new HttpLambdaIntegration("CreateOrderIntegration", createOrder),
      authorizer,
    });

    httpApi.addRoutes({
      path: "/orders",
      methods: [apigw.HttpMethod.GET],
      integration: new HttpLambdaIntegration("ListOrdersIntegration", listOrders),
      authorizer,
    });
  }
}
