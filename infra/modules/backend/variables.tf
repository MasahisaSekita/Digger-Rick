variable "project_name" {
  type = string
}

variable "aws_region" {
  type = string
}

variable "dynamodb_table_name" {
  type = string
}

variable "dynamodb_table_arn" {
  type = string
}

variable "lambda_zip_path" {
  type = string
}

variable "cors_origins" {
  type = list(string)
}

variable "alert_email" {
  type = string
}

variable "sentry_dsn" {
  type      = string
  default   = ""
  sensitive = true
}
