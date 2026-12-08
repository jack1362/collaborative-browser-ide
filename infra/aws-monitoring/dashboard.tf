resource "aws_cloudwatch_dashboard" "monitor" {
  dashboard_name = local.name
  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "HTTPS check success rate"
          region  = var.aws_region
          period  = 3600
          stat    = "Average"
          yAxis   = { left = { min = 0, max = 100, label = "%" } }
          metrics = [for endpoint in local.endpoints : [local.metric_namespace, "Available", "Endpoint", endpoint]]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "Successful HTTPS response time (ms)"
          region  = var.aws_region
          period  = local.check_period
          stat    = "Average"
          metrics = [for endpoint in local.endpoints : [local.metric_namespace, "ResponseTime", "Endpoint", endpoint]]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "Lambda errors"
          region  = var.aws_region
          period  = local.check_period
          stat    = "Sum"
          metrics = [["AWS/Lambda", "Errors", "FunctionName", aws_lambda_function.monitor.function_name]]
        }
      },
      {
        type   = "alarm"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "Monitoring alarms"
          alarms = concat([for alarm in aws_cloudwatch_metric_alarm.endpoint : alarm.arn], [aws_cloudwatch_metric_alarm.missing_results.arn])
        }
      }
    ]
  })
}
