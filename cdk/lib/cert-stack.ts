import { CfnOutput, Stack, StackProps } from "aws-cdk-lib";
import { CfnCertificate } from "aws-cdk-lib/aws-certificatemanager";
import { Construct } from "constructs";

export interface OcwcCertStackProps extends StackProps {
  /** e.g. opencourseware.adityanair.tech */
  domainName: string;
}

/**
 * Stack 1 — public ACM certificate, DNS-validated, NON-BLOCKING.
 *
 * Uses the L1 construct deliberately: the L2 `Certificate` defaults to EMAIL
 * validation, and CloudFormation then blocks CREATE_IN_PROGRESS until someone
 * clicks the confirmation email. `CfnCertificate` with ValidationMethod=DNS
 * completes immediately (cert sits in PENDING_VALIDATION) and ACM auto-issues
 * + auto-renews forever once the CNAME records exist.
 *
 * Deploy FIRST, then read the validation records:
 *   aws acm describe-certificate --region us-east-1 --certificate-arn <arn> \
 *     --query 'Certificate.DomainValidationOptions[].{Name:ResourceRecordName,Value:ResourceRecordValue,Type:ResourceRecordType}'
 * and add the CNAMEs at get.tech (minimum TTL there is 4 h — issuance can take
 * a while; keep the records permanently, ACM renewal depends on them).
 *
 * The hub stack deploys only after Status = ISSUED (CloudFront rejects pending
 * certs for alternate domain names).
 */
export class OcwcCertStack extends Stack {
  /** Certificate ARN — the hub stack imports it by ARN (plain string export). */
  public readonly certificateArn: string;

  constructor(scope: Construct, id: string, props: OcwcCertStackProps) {
    super(scope, id, props);

    const cert = new CfnCertificate(this, "OcwcCert", {
      domainName: props.domainName,
      validationMethod: "DNS",
    });

    this.certificateArn = cert.attrCertificateArn;

    new CfnOutput(this, "CertificateArn", {
      value: this.certificateArn,
      description: "ACM cert ARN (us-east-1) for the CloudFront distribution",
    });
  }
}