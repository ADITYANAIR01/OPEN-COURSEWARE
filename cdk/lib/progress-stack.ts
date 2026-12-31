import { join } from "node:path";
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  StackProps,
} from "aws-cdk-lib";
import { Architecture, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import {
  AttributeType,
  BillingMode,
  CfnTable,
  Table,
} from "aws-cdk-lib/aws-dynamodb";
import {
  AccountRecovery,
  UserPool,
  UserPoolClient,
} from "aws-cdk-lib/aws-cognito";
import {
  CorsHttpMethod,
  HttpApi,
  HttpMethod,
} from "aws-cdk-lib/aws-apigatewayv2";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { CfnStage } from "aws-cdk-lib/aws-apigatewayv2";
import { Construct } from "constructs";

export interface OcwcProgressStackProps extends StackProps {
  domainName: string;
}

/**
 * Stack 3 — cross-device progress sync (Pattern 2 Phase ③).
 *
 * Cognito user pool (10K MAU always-free tier) → HTTP API JWT authorizer
 * (Function URLs can't do JWT — re-evaluation §3.3) → arm64 Lambda
 * (reserved-concurrency-capped = hard cost ceiling) → DynamoDB on-demand
 * (one item per progress entry; PITR on). Signed-out use stays
 * localStorage-only ("merge-on-login" pattern — no login wall added).
 *
 * The SPA reads {endpoint, userPoolId, clientId} from /sync-config.json,
 * generated in CI from this stack's outputs (see .github/workflows/deploy.yml).
 * ≈$0.05/mo realistic, $0 inside free tiers at personal scale.
 */
export class OcwcProgressStack extends Stack {
  constructor(scope: Construct, id: string, props: OcwcProgressStackProps) {
    super(scope, id, props);

    // ── State ──────────────────────────────────────────────────────────────
    const table = new Table(this, "ProgressTable", {
      tableName: "ocw-progress",
      partitionKey: { name: "PK", type: AttributeType.STRING },
      sortKey: { name: "SK", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // PITR via L1 override (prop name varies across CDK versions; the
    // CloudFormation property is stable). ~$0.002/mo at this table's size.
    const cfnTable = table.node.defaultChild as CfnTable;
    cfnTable.addPropertyOverride("PointInTimeRecoverySpecification", {
      PointInTimeRecoveryEnabled: true,
    });

    // ── Auth ───────────────────────────────────────────────────────────────
    const pool = new UserPool(this, "ProgressUsers", {
      userPoolName: "ocw-hub-users",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: false },
      },
      accountRecovery: AccountRecovery.EMAIL_ONLY,
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(3),
      },
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const client = new UserPoolClient(this, "ProgressClient", {
      userPool: pool,
      userPoolClientName: "ocw-hub-spa",
      generateSecret: false,
      authFlows: { userSrp: true },
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
    });

    // ── Compute ────────────────────────────────────────────────────────────
    // lib/ -> ../lambda/progress/handler.ts. CDK app runs via tsx in CJS
    // mode (no "type": "module"), so __dirname is reliable here and in CI.
    const fn = new NodejsFunction(this, "ProgressHandler", {
      entry: join(__dirname, "../lambda/progress/handler.ts"),
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      // Hard cost ceiling: even saturated 24/7 this caps at ~$23/mo;
      // realistic use is a few hundred requests/day (≈$0).
      reservedConcurrentExecutions: 2,
      environment: { PROGRESS_TABLE: table.tableName },
      // @aws-sdk/* is provided by the Lambda Node 22 runtime — keep the
      // bundle small; types still come from the devDependency at build time.
      bundling: { externalModules: ["@aws-sdk/*"] },
    });
    table.grantReadWriteData(fn);

    // ── API ────────────────────────────────────────────────────────────────
    const authorizer = new HttpUserPoolAuthorizer("ProgressJwt", pool, {
      userPoolClients: [client],
    });

    const api = new HttpApi(this, "ProgressApi", {
      apiName: "ocw-progress",
      corsPreflight: {
        allowOrigins: [`https://${props.domainName}`],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.PUT],
        allowHeaders: ["Authorization", "Content-Type"],
        maxAge: Duration.minutes(10),
      },
    });
    api.addRoutes({
      path: "/progress",
      methods: [HttpMethod.GET, HttpMethod.PUT],
      authorizer,
      integration: new HttpLambdaIntegration("ProgressIntegration", fn),
    });
    // Stage throttle (free) — blunts sync-storm loops before Lambda runs.
    // HTTP API throttling lives on the stage's DefaultRouteSettings; set via
    // L1 overrides (property shape across CDK versions is what it is).
    if (api.defaultStage) {
      const cfnStage = api.defaultStage.node.defaultChild as CfnStage;
      cfnStage.addPropertyOverride("DefaultRouteSettings.ThrottlingBurstLimit", 40);
      cfnStage.addPropertyOverride("DefaultRouteSettings.ThrottlingRateLimit", 20);
    }

    new CfnOutput(this, "ProgressApiUrl", {
      value: api.apiEndpoint ?? "",
      description: "Base URL; SPA calls {endpoint}/progress with a Cognito ID token",
    });
    new CfnOutput(this, "UserPoolId", { value: pool.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: client.userPoolClientId });
    new CfnOutput(this, "ProgressTableName", { value: table.tableName });
  }
}
