# Keeps a flood of requests from turning into a bill.

resource "aws_sns_topic" "alerts" {
  name = "bagirata-alerts"
}

resource "aws_sns_topic_subscription" "alerts" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# Emergency brake. Normal use is a few dozen requests in 5 minutes; at 1000 something is
# wrong, so the API is switched off rather than left running up a bill. The next
# "terraform apply" switches it back on.
resource "aws_cloudwatch_metric_alarm" "traffic_spike" {
  alarm_name          = "bagirata-traffic-spike"
  alarm_description   = "BagiRata API got an abnormal number of requests and was switched off"
  namespace           = "AWS/Lambda"
  metric_name         = "Invocations"
  dimensions          = { FunctionName = aws_lambda_function.api.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1000
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_lambda_function.switch_off.arn, aws_sns_topic.alerts.arn]
}

data "archive_file" "switch_off" {
  type        = "zip"
  source_file = "${path.module}/switch-off.mjs"
  output_path = "${path.module}/.terraform/switch-off.zip"
}

resource "aws_iam_role" "switch_off" {
  name               = "bagirata-switch-off"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "switch_off_logs" {
  role       = aws_iam_role.switch_off.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "switch_off" {
  name = "switch-off-api"
  role = aws_iam_role.switch_off.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "lambda:PutFunctionConcurrency"
      Resource = aws_lambda_function.api.arn
    }]
  })
}

resource "aws_cloudwatch_log_group" "switch_off" {
  name              = "/aws/lambda/bagirata-switch-off"
  retention_in_days = 14
}

resource "aws_lambda_function" "switch_off" {
  function_name    = "bagirata-switch-off"
  role             = aws_iam_role.switch_off.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "switch-off.handler"
  filename         = data.archive_file.switch_off.output_path
  source_code_hash = data.archive_file.switch_off.output_base64sha256
  timeout          = 15

  environment {
    variables = { API_FUNCTION = aws_lambda_function.api.function_name }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.switch_off.name
  }
}

resource "aws_lambda_permission" "alarm_can_switch_off" {
  function_name = aws_lambda_function.switch_off.function_name
  action        = "lambda:InvokeFunction"
  principal     = "lambda.alarms.cloudwatch.amazonaws.com"
  source_arn    = aws_cloudwatch_metric_alarm.traffic_spike.arn
}

# Only warns, it stops nothing - and AWS updates cost figures a few times a day at most.
resource "aws_budgets_budget" "monthly" {
  name         = "bagirata-monthly"
  budget_type  = "COST"
  time_unit    = "MONTHLY"
  limit_amount = "1"
  limit_unit   = "USD"

  notification {
    notification_type          = "ACTUAL"
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    notification_type          = "FORECASTED"
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    subscriber_email_addresses = [var.alert_email]
  }
}
