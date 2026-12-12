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
  distribution: cloudfront.Distribution; // the site CloudFront also delivers the API (Phase 5.1)
}

export class Api extends Construct {
  public readonly url: string;
  public readonly functions: lambda.IFunction[] = []; // Phase 5.3: shown on the dashboard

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

    // One Lambda per job, each with only the permission it needs (least privilege)
    const listProducts = apiFunction("ListProducts", "list-products");
    props.table.grant(listProducts, "dynamodb:Query", "dynamodb:Scan"); // read only (table and its index)

    const createProduct = apiFunction("CreateProduct", "create-product");
    props.table.grant(createProduct, "dynamodb:PutItem"); // write one item, nothing else

    // Cart (Phase 3): items in the user's drawer, PK=USER#<sub> / SK=CART#<productId>
    const getCart = apiFunction("GetCart", "get-cart");
    props.table.grant(getCart, "dynamodb:Query"); // opens only the user's drawer

    const setCartItem = apiFunction("SetCartItem", "set-cart-item");
    props.table.grant(setCartItem, "dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem");

    const removeCartItem = apiFunction("RemoveCartItem", "remove-cart-item");
    props.table.grant(removeCartItem, "dynamodb:DeleteItem");

    // Orders (Phase 3.2): checkout writes a PENDING order and publishes to the queue
    const createOrder = apiFunction("CreateOrder", "create-order", {
      QUEUE_URL: props.ordersQueue.queueUrl,
    });
    // The transaction (order + cart cleanup) needs PutItem and DeleteItem
    props.table.grant(
      createOrder,
      "dynamodb:Query",
      "dynamodb:BatchGetItem",
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    );
    props.ordersQueue.grantSendMessages(createOrder); // can publish, cannot read or delete messages

    // "My orders" (beyond the guide, approved): lets the customer follow the status
    const listOrders = apiFunction("ListOrders", "list-orders");
    props.table.grant(listOrders, "dynamodb:Query"); // opens only the user's drawer

    // HTTP API: the "building lobby". Simpler and cheaper than the REST API
    const httpApi = new apigw.HttpApi(this, "HttpApi", {
      apiName: "marketplace-api",
      createDefaultStage: false, // created below, with throttling
      // The published site calls the API through its own CloudFront (same domain, no CORS needed),
      // but `npm run dev` (localhost) calls it from another domain: the browser needs CORS.
      // Any origin is fine: access is controlled by the Authorization header, not by cookies.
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

    // Stage named "api": its URL ends in /api, the same path the site CloudFront uses
    // (<site>/api/products). CloudFront forwards the path as is and the routes stay /products.
    const stage = new apigw.HttpStage(this, "ApiStage", {
      httpApi,
      stageName: "api",
      autoDeploy: true,
      // The HTTP API is paid per request: caps the damage (and the bill) if someone hammers it
      throttle: { rateLimit: 10, burstLimit: 20 },
    });
    this.url = stage.url;

    // Phase 5.1 (optional part of the guide): the site CloudFront in front of the API too.
    // Site, photos and API under one address: <site>/api/... goes to the API Gateway.
    const apiDomain = `${httpApi.apiId}.execute-api.${cdk.Stack.of(this).region}.${cdk.Stack.of(this).urlSuffix}`;
    props.distribution.addBehavior("api/*", new origins.HttpOrigin(apiDomain), {
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY, // a redirect would turn a POST into a GET
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL, // the API also receives POST, PUT and DELETE
      // Cart and orders change all the time: CloudFront only forwards, it never caches
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      // Forwards the token (Authorization) and the filters (?category=...). The Host header stays
      // the API's own, otherwise API Gateway would not know which API is being called.
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    });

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

    // Cart and orders: always protected (the Lambdas then check the customer group)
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
