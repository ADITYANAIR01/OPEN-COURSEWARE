#!/usr/bin/env node
import { App } from "aws-cdk-lib";
import { OcwcCertStack } from "../lib/cert-stack";
import { OcwcHubStack } from "../lib/hub-stack";
import { OcwcProgressStack } from "../lib/progress-stack";

const app = new App();

// Pinned: everything lives in us-east-1 (CloudFront certs must be issued there;
// all architecture pricing was verified there). Do NOT rely on the CLI's default region.
const account = app.node.tryGetContext("account") as string;
const region = (app.node.tryGetContext("region") as string) || "us-east-1";
const domainName =
  (app.node.tryGetContext("domainName") as string) ||
  "opencourseware.adityanair.tech";
const env = { account, region };

// Stack 1: ACM certificate (deploy first; DNS validation records go to get.tech).
const certStack = new OcwcCertStack(app, "OcwcCertStack", {
  env,
  domainName,
});

// Stack 2: buckets + OAC + the single CloudFront distribution.
// Deploys only after the certificate is ISSUED (CloudFront rejects pending certs
// for alternate domain names). The cert crosses stacks as a plain ARN string.
new OcwcHubStack(app, "OcwcHubStack", {
  env,
  domainName,
  certificateArn: certStack.certificateArn,
});

// Stack 3: cross-device progress sync (Cognito + HTTP API + Lambda + DynamoDB).
// Independent of the hub stack — deploys after it; CI generates the SPA's
// /sync-config.json from its outputs.
new OcwcProgressStack(app, "OcwcProgressStack", {
  env,
  domainName,
});