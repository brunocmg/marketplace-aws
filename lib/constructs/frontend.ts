import * as cdk from "aws-cdk-lib/core";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import { Construct } from "constructs";

export interface FrontendProps {
  // Phase 5.2, off by default: the custom domain and its HTTPS certificate
  customDomain?: { domainName: string; certificate: acm.ICertificate };
}

export class Frontend extends Construct {
  public readonly bucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: FrontendProps = {}) {
    super(scope, id);

    // Private bucket: holds the original site files, closed to the public
    this.bucket = new s3.Bucket(this, "SiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, // nobody reaches the bucket directly
      enforceSSL: true, // refuses requests without HTTPS
      removalPolicy: cdk.RemovalPolicy.DESTROY, // lets `cdk destroy` delete it (learning project only!)
      autoDeleteObjects: true, // empties the bucket before deleting it (S3 refuses to delete a non-empty bucket)
    });

    // CloudFront in front of the bucket. The OAC is the "badge": CloudFront signs
    // every request and the bucket policy only accepts requests from this distribution.
    this.distribution = new cloudfront.Distribution(this, "SiteDistribution", {
      defaultRootObject: "index.html",
      // Without a custom domain, CloudFront answers only at xxxx.cloudfront.net
      domainNames: props.customDomain ? [props.customDomain.domainName] : undefined,
      certificate: props.customDomain?.certificate,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
    });
  }
}
