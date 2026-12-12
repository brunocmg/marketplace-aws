import * as cdk from "aws-cdk-lib/core";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as actions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";

export interface MonitoringProps {
  functions: lambda.IFunction[];
  table: dynamodb.ITable;
  ordersQueue: sqs.IQueue;
  deadLetterQueue: sqs.IQueue;
  alertEmail?: string; // from `-c alertEmail=...` (never written in the code)
}

// Phase 5.3: the "instrument panel". Lambda, DynamoDB and SQS already send these metrics
// to CloudWatch for free: no custom metric is created. Free tier: 3 dashboards of up to
// 50 metrics and 10 alarms (this one + the billing alarm = 2).
export class Monitoring extends Construct {
  constructor(scope: Construct, id: string, props: MonitoringProps) {
    super(scope, id);

    // One line per Lambda, named after it (e.g. "CreateOrder")
    const perFunction = (metric: (fn: lambda.IFunction) => cloudwatch.IMetric) =>
      props.functions.map(metric);
    const label = (fn: lambda.IFunction) => ({ label: fn.node.id });

    // DynamoDB counts the consumed capacity per period: dividing by the period (in seconds)
    // gives units per second, the same unit as the provisioned capacity (5/5)
    // (each expression needs its own id, e.g. "read" and "write")
    const perSecond = (id: string, metric: cloudwatch.Metric, labelText: string) =>
      new cloudwatch.MathExpression({
        expression: `${id} / PERIOD(${id})`,
        usingMetrics: { [id]: metric },
        label: labelText,
      });
    const tableMetric = (metricName: string, statistic: string) =>
      new cloudwatch.Metric({
        namespace: "AWS/DynamoDB",
        metricName,
        dimensionsMap: { TableName: props.table.tableName },
        statistic,
      });

    // Extra approved by the user: 1 message in the DLQ = an order stuck that nobody will
    // process on its own. Alarm on the dashboard and, with alertEmail, an e-mail.
    const deadLetterAlarm = new cloudwatch.Alarm(this, "DeadLetterAlarm", {
      alarmName: "marketplace-orders-dlq-not-empty",
      alarmDescription: "An order message failed 3 times and went to marketplace-orders-dlq",
      metric: props.deadLetterQueue.metricApproximateNumberOfMessagesVisible({ label: "DLQ messages" }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING, // an idle queue sends no data
    });
    if (props.alertEmail) {
      const alertsTopic = new sns.Topic(this, "AlertsTopic", { displayName: "Marketplace alerts" });
      alertsTopic.addSubscription(new subscriptions.EmailSubscription(props.alertEmail));
      deadLetterAlarm.addAlarmAction(new actions.SnsAction(alertsTopic));
    } else {
      cdk.Annotations.of(this).addWarningV2(
        "monitoring:no-email",
        "No alert e-mail: the DLQ alarm only shows on the dashboard. Deploy with -c alertEmail=you@example.com to get an e-mail",
      );
    }

    const dashboard = new cloudwatch.Dashboard(this, "Dashboard", {
      dashboardName: "marketplace",
    });

    dashboard.addWidgets(
      // Lambda: is it being called, is it failing, is it slow?
      new cloudwatch.GraphWidget({
        title: "Lambda invocations",
        left: perFunction((fn) => fn.metricInvocations(label(fn))),
        width: 8,
      }),
      new cloudwatch.GraphWidget({
        title: "Lambda errors",
        left: perFunction((fn) => fn.metricErrors(label(fn))),
        width: 8,
      }),
      new cloudwatch.GraphWidget({
        title: "Lambda duration (average, ms)",
        left: perFunction((fn) => fn.metricDuration({ ...label(fn), statistic: "Average" })),
        width: 8,
      }),
    );

    dashboard.addWidgets(
      // DynamoDB: how close the table is to its 5/5 limit (the GSIs have their own 5/5)
      new cloudwatch.GraphWidget({
        title: "DynamoDB capacity per second (table)",
        left: [
          perSecond("read", props.table.metricConsumedReadCapacityUnits(), "Read consumed"),
          tableMetric("ProvisionedReadCapacityUnits", "Average").with({ label: "Read provisioned" }),
          perSecond("write", props.table.metricConsumedWriteCapacityUnits(), "Write consumed"),
          tableMetric("ProvisionedWriteCapacityUnits", "Average").with({ label: "Write provisioned" }),
        ],
        width: 12,
      }),
      // A throttle is a request refused for lack of capacity: should stay at zero
      new cloudwatch.GraphWidget({
        title: "DynamoDB throttles",
        left: [
          tableMetric("ReadThrottleEvents", "Sum").with({ label: "Read throttles" }),
          tableMetric("WriteThrottleEvents", "Sum").with({ label: "Write throttles" }),
        ],
        width: 12,
      }),
    );

    dashboard.addWidgets(
      // SQS: orders waiting for the payment Lambda (should drop back to zero quickly)
      new cloudwatch.GraphWidget({
        title: "Orders queue: messages waiting",
        left: [props.ordersQueue.metricApproximateNumberOfMessagesVisible({ label: "marketplace-orders" })],
        width: 12,
      }),
      // The DLQ graph is the alarm itself: it turns red with 1 message
      new cloudwatch.AlarmWidget({
        title: "DLQ: failed orders (alarm)",
        alarm: deadLetterAlarm,
        width: 12,
      }),
    );
  }
}
