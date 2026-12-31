import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  StackProps,
} from "aws-cdk-lib";
import {
  BlockPublicAccess,
  Bucket,
  BucketEncryption,
} from "aws-cdk-lib/aws-s3";
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  HttpVersion,
  PriceClass,
  S3OriginAccessControl,
  SecurityPolicyProtocol,
  ViewerProtocolPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import { Construct } from "constructs";

export interface OcwcHubStackProps extends StackProps {
  domainName: string;
  /** ARN of the us-east-1 ACM cert from OcwcCertStack (plain string export). */
  certificateArn: string;
}

/**
 * Stack 2 — storage + the single CloudFront distribution.
 *
 * ONE distribution, TWO origins, path-based cache behaviors (chosen because the
 * project uses a single subdomain — opencourseware.adityanair.tech):
 *   /media/*, /thumb/*   → S3 library bucket  (video Range/206, immutable-ish cache)
 *   /*           (default) → S3 web-dist bucket (SPA + catalog/manifest artifacts)
 *
 * Privacy: Block Public Access + OAC (sigv4, always — the default signing) +
 * the SourceArn-conditioned bucket policy that `withOriginAccessControl` adds
 * automatically (OAC alone does NOT lock the bucket; the policy does).
 */
export class OcwcHubStack extends Stack {
  constructor(scope: Construct, id: string, props: OcwcHubStackProps) {
    super(scope, id, props);

    // ── Storage ────────────────────────────────────────────────────────────
    const webBucket = new Bucket(this, "WebDist", {
      bucketName: "adityanair-ocw-web",
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const libraryBucket = new Bucket(this, "Library", {
      bucketName: "adityanair-ocw-library",
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // Old versions linger only 30 days (rollback window for a bad re-upload).
    libraryBucket.addLifecycleRule({
      noncurrentVersionExpiration: Duration.days(30),
    });

    // ── Origin Access Control (sigv4, always-signed — construct default) ───
    const oac = new S3OriginAccessControl(this, "OcwcOac");

    // ── Distribution (alias activates once the ACM cert is ISSUED) ─────────
    const certificate = Certificate.fromCertificateArn(
      this,
      "OcwcCertImport",
      props.certificateArn
    );
    const dist = new Distribution(this, "OcwcDist", {
      domainNames: [props.domainName],
      certificate,
      defaultRootObject: "index.html",
      priceClass: PriceClass.PRICE_CLASS_ALL,
      httpVersion: HttpVersion.HTTP2_AND_3,
      minimumProtocolVersion: SecurityPolicyProtocol.TLS_V1_2_2021,
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(webBucket, {
          originAccessControl: oac,
        }),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        compress: true,
      },
      additionalBehaviors: {
        "media/*": {
          origin: S3BucketOrigin.withOriginAccessControl(libraryBucket, {
            originAccessControl: oac,
          }),
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: CachePolicy.CACHING_OPTIMIZED,
          compress: false, // mp4 is already compressed; Range/206 passes through
        },
        "thumb/*": {
          origin: S3BucketOrigin.withOriginAccessControl(libraryBucket, {
            originAccessControl: oac,
          }),
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: CachePolicy.CACHING_OPTIMIZED,
          compress: true,
        },
        // HLS renditions (Phase ⑤, scripts/make-hls.py → s3 hls/ prefix):
        // segments are immutable; playlist must revalidate. CACHING_OPTIMIZED
        // honors origin Cache-Control (upload sets max-age on .ts, short on .m3u8).
        "hls/*": {
          origin: S3BucketOrigin.withOriginAccessControl(libraryBucket, {
            originAccessControl: oac,
          }),
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: CachePolicy.CACHING_OPTIMIZED,
          compress: false,
        },
      },
    });

    new CfnOutput(this, "SiteUrl", {
      value: `https://${props.domainName}`,
    });
    new CfnOutput(this, "DistributionDomainName", {
      value: dist.distributionDomainName,
      description: "CNAME target for opencourseware.adityanair.tech at get.tech",
    });
    new CfnOutput(this, "DistributionId", { value: dist.distributionId });
    new CfnOutput(this, "WebBucketName", { value: webBucket.bucketName });
    new CfnOutput(this, "LibraryBucketName", {
      value: libraryBucket.bucketName,
    });
  }
}