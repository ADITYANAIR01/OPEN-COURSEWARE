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
import { Topic } from "aws-cdk-lib/aws-sns";
import { SnsAction } from "aws-cdk-lib/aws-cloudwatch-actions";
import { Alarm, ComparisonOperator, Metric, TreatMissingData } from "aws-cdk-lib/aws-cloudwatch";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";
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
      // SRP stays enabled; USER_PASSWORD_AUTH added so the zero-build SPA can
      // sign in over TLS directly to Cognito without bundling an SDK. Tradeoff
      // (personal project): password transits TLS to AWS only, never stored;
      // revisit SRP-only before any real user base (see BACKLOG ③).
      authFlows: { userSrp: true, userPassword: true },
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

    // ── Guardrails (Phase ④) ───────────────────────────────────────────────
    // One SNS topic receives alarm + budget notifications. Subscribe an email
    // with: aws sns subscribe --topic-arn <AlertsTopicArn> --protocol email
    // --notification-endpoint you@example.com (then confirm via inbox link).
    const alerts = new Topic(this, "Alerts", { displayName: "ocw-alerts" });

    new Alarm(this, "LambdaErrorsAlarm", {
      alarmDescription: "Progress-sync Lambda errors (>0 in 5 min)",
      metric: new Metric({
        namespace: "AWS/Lambda",
        metricName: "Errors",
        dimensionsMap: { FunctionName: fn.functionName },
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
      threshold: 1,
      comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: TreatMissingData.IGNORE,
    }).addAlarmAction(new SnsAction(alerts));

    new Alarm(this, "Api5xxAlarm", {
      alarmDescription: "Progress API 5xx responses (>=5 in 5 min)",
      metric: new Metric({
        namespace: "AWS/ApiGatewayV2",
        metricName: "5xx",
        dimensionsMap: { ApiId: api.apiId },
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
      threshold: 5,
      comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: TreatMissingData.IGNORE,
    }).addAlarmAction(new SnsAction(alerts));

    // S3 request-spike tripwire (media bucket; daily GET count). Legit use is
    // ~hundreds–low thousands/day; 100k/day means a misconfigured client or
    // abuse. (Standard S3 request metrics arrive daily; alarm is coarse by design.)
    new Alarm(this, "S3GetSpikeAlarm", {
      alarmDescription: "Library bucket GET requests >100k/day (spike tripwire)",
      metric: new Metric({
        namespace: "AWS/S3",
        metricName: "NumberOfGetRequests",
        dimensionsMap: { BucketName: "adityanair-ocw-library" },
        statistic: "Sum",
        period: Duration.days(1),
      }),
      threshold: 100_000,
      comparisonOperator: ComparisonOperator.GREATER_THAN_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: TreatMissingData.IGNORE,
    }).addAlarmAction(new SnsAction(alerts));

    // $25/mo account budget (alert-only budgets are free). Actual spend at
    // personal scale is ~$1/mo; this is a runaway-cost tripwire, not a meter.
    new CfnBudget(this, "MonthlyBudget", {
      budget: {
        budgetName: "ocw-monthly-25",
        budgetLimit: { amount: 25, unit: "USD" },
        budgetType: "COST",
        timeUnit: "MONTHLY",
      },
      notificationsWithSubscribers: [
        {
          notification: {
            notificationType: "ACTUAL",
            comparisonOperator: "GREATER_THAN",
            threshold: 80,
            thresholdType: "PERCENTAGE",
          },
          subscribers: [{ subscriptionType: "SNS", address: alerts.topicArn }],
        },
        {
          notification: {
            notificationType: "FORECASTED",
            comparisonOperator: "GREATER_THAN",
            threshold: 100,
            thresholdType: "PERCENTAGE",
          },
          subscribers: [{ subscriptionType: "SNS", address: alerts.topicArn }],
        },
      ],
    });

    new CfnOutput(this, "ProgressApiUrl", {
      value: api.apiEndpoint ?? "",
      description: "Base URL; SPA calls {endpoint}/progress with a Cognito ID token",
    });
    new CfnOutput(this, "UserPoolId", { value: pool.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: client.userPoolClientId });
    new CfnOutput(this, "ProgressTableName", { value: table.tableName });
    new CfnOutput(this, "AlertsTopicArn", { value: alerts.topicArn });
  }
}
