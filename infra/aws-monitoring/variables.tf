variable "aws_region" {
  description = "AWS Region for the monitoring resources."
  type        = string
  default     = "us-east-1"
}

variable "site_origin" {
  description = "Public HTTPS origin of the site, with no trailing slash."
  type        = string
  default     = "https://ide.jacklenhart.com"

  validation {
    condition     = can(regex("^https://[a-zA-Z0-9][a-zA-Z0-9.-]*[a-zA-Z0-9]$", var.site_origin))
    error_message = "Use an HTTPS hostname with no port, path, or trailing slash."
  }
}

variable "alert_email" {
  description = "Email address for the SNS monitoring subscription."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$", var.alert_email))
    error_message = "Enter a valid email address."
  }
}
