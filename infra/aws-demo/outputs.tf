output "bucket_name" {
  description = "Set this as the AWS_DEMO_BUCKET GitHub environment variable."
  value       = aws_s3_bucket.site.id
}

output "cloudfront_distribution_id" {
  description = "Set this as the AWS_DEMO_DISTRIBUTION_ID GitHub environment variable."
  value       = aws_cloudfront_distribution.site.id
}

output "cloudfront_url" {
  description = "Public URL when a custom domain is not configured."
  value       = "https://${aws_cloudfront_distribution.site.domain_name}"
}

output "github_actions_role_arn" {
  description = "Set this as the AWS_DEMO_ROLE_ARN GitHub environment variable."
  value       = aws_iam_role.github_deploy.arn
}
