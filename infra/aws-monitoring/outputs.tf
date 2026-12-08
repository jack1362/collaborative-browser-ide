output "dashboard_url" {
  description = "Open the monitoring dashboard in the AWS console."
  value       = "https://console.aws.amazon.com/cloudwatch/home?region=${var.aws_region}#dashboards:name=${aws_cloudwatch_dashboard.monitor.dashboard_name}"
}

output "lambda_name" {
  description = "Lambda function name for manual verification."
  value       = aws_lambda_function.monitor.function_name
}

output "alerts_topic_arn" {
  description = "SNS topic ARN for sending a test notification."
  value       = aws_sns_topic.alerts.arn
}

output "aws_region" {
  description = "Region where the monitoring stack was deployed."
  value       = var.aws_region
}
