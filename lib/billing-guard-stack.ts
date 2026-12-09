import * as cdk from 'aws-cdk-lib/core';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

export interface BillingGuardStackProps extends cdk.StackProps {
  alertEmail?: string;
}

// Cost protection: the first stack deployed to the account, before any other resource
export class BillingGuardStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: BillingGuardStackProps) {
    super(scope, id, props);

    if (!props.alertEmail) {
      cdk.Annotations.of(this).addWarningV2(
        'billing-guard:no-email',
        'No alert e-mail: deploy with -c alertEmail=you@example.com to create the budgets and the billing alarm',
      );
      return;
    }

    // AWS Budgets: one budget of US$ 1 and another of US$ 5, both alerting by e-mail
    for (const limitUsd of [1, 5]) {
      new budgets.CfnBudget(this, `Budget${limitUsd}Usd`, {
        budget: {
          budgetName: `marketplace-${limitUsd}-usd`,
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: limitUsd, unit: 'USD' },
        },
        notificationsWithSubscribers: [
          // Actual spend went over the limit
          budgetAlert('ACTUAL', props.alertEmail),
          // The forecast for the month goes over the limit: warns before it happens
          budgetAlert('FORECASTED', props.alertEmail),
        ],
      });
    }

    // CloudWatch Billing Alert: billing metrics only exist in us-east-1
    const billingTopic = new sns.Topic(this, 'BillingAlerts', { displayName: 'Marketplace billing alerts' });
    billingTopic.addSubscription(new subscriptions.EmailSubscription(props.alertEmail));

    const estimatedCharges = new cloudwatch.Metric({
      namespace: 'AWS/Billing',
      metricName: 'EstimatedCharges',
      dimensionsMap: { Currency: 'USD' },
      statistic: 'Maximum',
      period: cdk.Duration.hours(6), // AWS updates this metric a few times a day
    });

    const billingAlarm = new cloudwatch.Alarm(this, 'EstimatedChargesAlarm', {
      alarmName: 'marketplace-estimated-charges',
      alarmDescription: 'Estimated charges for the month went over US$ 1',
      metric: estimatedCharges,
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    billingAlarm.addAlarmAction(new actions.SnsAction(billingTopic));
  }
}

function budgetAlert(
  type: 'ACTUAL' | 'FORECASTED',
  email: string,
): budgets.CfnBudget.NotificationWithSubscribersProperty {
  return {
    notification: {
      notificationType: type,
      comparisonOperator: 'GREATER_THAN',
      threshold: 100,
      thresholdType: 'PERCENTAGE',
    },
    subscribers: [{ subscriptionType: 'EMAIL', address: email }],
  };
}
