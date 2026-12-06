output "api_endpoint" {
  description = "API Gateway HTTP API base URL (use as VITE_API_BASE_URL when building apps/web)"
  value       = module.backend.api_endpoint
}

output "dynamodb_table_name" {
  description = "DynamoDB single-table name"
  value       = module.data.table_name
}

output "lambda_function_name" {
  description = "Backend Spring Boot Lambda function name"
  value       = module.backend.lambda_function_name
}

output "frontend_bucket_name" {
  description = "S3 bucket name for static web bundle (when enable_cloudfront_frontend = true)"
  value       = var.enable_cloudfront_frontend ? module.frontend[0].bucket_name : null
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID for cache invalidation"
  value       = var.enable_cloudfront_frontend ? module.frontend[0].distribution_id : null
}

output "frontend_url" {
  description = "Public HTTPS URL of CloudFront frontend"
  value       = var.enable_cloudfront_frontend ? "https://${module.frontend[0].cloudfront_domain_name}" : null
}
