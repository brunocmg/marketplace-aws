import * as cdk from "aws-cdk-lib/core";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as iam from "aws-cdk-lib/aws-iam";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface ImagesProps {
  table: dynamodb.ITable;
  distribution: cloudfront.Distribution;
}

export class Images extends Construct {
  public readonly bucket: s3.Bucket;
  public readonly uploadFunction: NodejsFunction;

  constructor(scope: Construct, id: string, props: ImagesProps) {
    super(scope, id);

    this.bucket = new s3.Bucket(this, "ImagesBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.POST],
          allowedOrigins: ["*"],
          allowedHeaders: ["*"],
        },
      ],
    });

    this.uploadFunction = new NodejsFunction(this, "ImageUpload", {
      entry: path.join(__dirname, "../../lambda/image-upload/index.ts"),
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: { BUCKET_NAME: this.bucket.bucketName, TABLE_NAME: props.table.tableName },
      bundling: { externalModules: [] },
    });

    this.uploadFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:PutObject"],
        resources: [this.bucket.arnForObjects("products/*")],
      }),
    );

    props.table.grant(this.uploadFunction, "dynamodb:UpdateItem");

    props.distribution.addBehavior("products/*", origins.S3BucketOrigin.withOriginAccessControl(this.bucket), {
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    });
  }
}
