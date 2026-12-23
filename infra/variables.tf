variable "project_name" {
  description = "Resource name prefix"
  type        = string
  default     = "digger-rick"
}

variable "aws_region" {
  description = "AWS deployment region"
  type        = string
  default     = "us-east-1"
}

variable "budget_alert_email" {
  description = "Email address to receive AWS budget and CloudWatch error alerts"
  type        = string
}

variable "budget_limit_usd" {
  description = "Monthly AWS cost threshold in USD"
  type        = string
  default     = "1.0"
}

variable "enable_cloudfront_frontend" {
  description = "Create S3 + CloudFront hosting for apps/web (set false if hosting web on Vercel only)"
  type        = bool
  default     = true
}

variable "extra_cors_origins" {
  description = "Additional allowed frontend origins (e.g. your Vercel URL or custom domain)"
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "lambda_zip_path" {
  description = "Path to the built apps/api Lambda assembly zip"
  type        = string
  default     = "../apps/api/target/digger-rick-api-lambda.zip"
}

variable "sentry_dsn" {
  description = "Optional Sentry DSN for API exception tracking (leave empty to disable)"
  type        = string
  default     = ""
  sensitive   = true
}
