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
  table: dynamodb.ITable; // the Lambda saves the photo path (imageKey) on the product
  distribution: cloudfront.Distribution; // the site CloudFront also delivers the photos
}

export class Images extends Construct {
  public readonly bucket: s3.Bucket;
  public readonly uploadFunction: NodejsFunction;

  constructor(scope: Construct, id: string, props: ImagesProps) {
    super(scope, id);

    // Separate private bucket: sellers can write here, never in the site bucket
    this.bucket = new s3.Bucket(this, "ImagesBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, // nobody reaches the bucket directly
      enforceSSL: true, // refuses requests without HTTPS
      removalPolicy: cdk.RemovalPolicy.DESTROY, // lets `cdk destroy` delete it (learning project only!)
      autoDeleteObjects: true, // empties the bucket before deleting it (S3 refuses to delete a non-empty bucket)
      // The browser sends the photo straight to S3 (another domain), so S3 must allow it.
      // Only POST, the method of the presigned upload. Any origin is fine: the signed URL is the permission.
      cors: [
        {
          allowedMethods: [s3.HttpMethods.POST],
          allowedOrigins: ["*"],
          allowedHeaders: ["*"],
        },
      ],
    });

    // The "front desk": signs a short-lived upload URL, the photo never passes through it
    this.uploadFunction = new NodejsFunction(this, "ImageUpload", {
      entry: path.join(__dirname, "../../lambda/image-upload/index.ts"),
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: { BUCKET_NAME: this.bucket.bucketName, TABLE_NAME: props.table.tableName },
      // @aws-sdk/s3-presigned-post is not part of the Lambda runtime, so the SDK is bundled with the code
      bundling: { externalModules: [] },
    });

    // Least privilege: the Lambda can only put objects under products/. The signed URL
    // inherits exactly this permission, so the seller can never do more than that.
    this.uploadFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:PutObject"],
        resources: [this.bucket.arnForObjects("products/*")],
      }),
    );

    // And it can only update an existing item (to save the imageKey), nothing else
    props.table.grant(this.uploadFunction, "dynamodb:UpdateItem");

    // The showcase gets the photos from the same CloudFront as the site: <site>/products/...
    // The OAC is the same "badge" as the site bucket: the bucket stays private and only
    // accepts requests signed by this distribution. Free tier, with cache and HTTPS.
    props.distribution.addBehavior("products/*", origins.S3BucketOrigin.withOriginAccessControl(this.bucket), {
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    });
  }
}
