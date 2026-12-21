import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import { Construct } from "constructs";

export interface DomainProps {
  domainName: string;
}

export class Domain extends Construct {
  public readonly domainName: string;
  public readonly zone: route53.PublicHostedZone;
  public readonly certificate: acm.Certificate;

  constructor(scope: Construct, id: string, props: DomainProps) {
    super(scope, id);
    this.domainName = props.domainName;

    this.zone = new route53.PublicHostedZone(this, "HostedZone", {
      zoneName: props.domainName,
    });

    this.certificate = new acm.Certificate(this, "Certificate", {
      domainName: props.domainName,
      validation: acm.CertificateValidation.fromDns(this.zone),
    });
  }

  pointTo(distribution: cloudfront.IDistribution) {
    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, "SiteAliasIPv4", { zone: this.zone, target });
    new route53.AaaaRecord(this, "SiteAliasIPv6", { zone: this.zone, target });
  }
}
