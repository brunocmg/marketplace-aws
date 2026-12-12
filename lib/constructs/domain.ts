import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import { Construct } from "constructs";

export interface DomainProps {
  domainName: string; // e.g. mymarketplace.com, from `-c domain=...` (never written in the code)
}

// Phase 5.2: custom domain. Only created when `-c domain=...` is given: without it the site
// keeps the xxxx.cloudfront.net address. Ready, but off: this project has no domain of its own.
export class Domain extends Construct {
  public readonly domainName: string;
  public readonly zone: route53.PublicHostedZone;
  public readonly certificate: acm.Certificate;

  constructor(scope: Construct, id: string, props: DomainProps) {
    super(scope, id);
    this.domainName = props.domainName;

    // Hosted zone: the domain's page in the internet "phone book" (DNS).
    // The only paid item of the guide: about US$ 0.50 per month.
    // The registrar of the domain must point to its name servers (NameServers output).
    this.zone = new route53.PublicHostedZone(this, "HostedZone", {
      zoneName: props.domainName,
    });

    // HTTPS certificate (free): proves the site really is this domain. ACM validates it
    // through a DNS record that CDK writes in the zone. CloudFront only accepts certificates
    // from us-east-1, so the stack goes to that region when the domain is on (see bin/).
    this.certificate = new acm.Certificate(this, "Certificate", {
      domainName: props.domainName,
      validation: acm.CertificateValidation.fromDns(this.zone),
    });
  }

  // The "phone book" entry: mymarketplace.com → the site CloudFront (IPv4 and IPv6)
  pointTo(distribution: cloudfront.IDistribution) {
    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, "SiteAliasIPv4", { zone: this.zone, target });
    new route53.AaaaRecord(this, "SiteAliasIPv6", { zone: this.zone, target });
  }
}
