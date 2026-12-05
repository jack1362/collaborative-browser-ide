variable "aws_region" {
  description = "AWS region for the S3 bucket."
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Name used for AWS resource tags and IAM resources."
  type        = string
  default     = "collab-ide"
}

variable "bucket_name" {
  description = "Globally unique S3 bucket name for the compiled frontend."
  type        = string
}

variable "github_repository" {
  description = "GitHub repository allowed to assume the deployment role."
  type        = string
  default     = "jack1362/collaborative-browser-ide"
}

variable "domain_name" {
  description = "Optional Route 53 hostname for the AWS demo, such as aws-ide.jacklenhart.com."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Optional Route 53 hosted zone ID. Required when domain_name is set."
  type        = string
  default     = ""
}
