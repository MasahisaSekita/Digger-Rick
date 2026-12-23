module "budgets" {
  source = "./modules/budgets"

  project_name       = var.project_name
  budget_limit_usd   = var.budget_limit_usd
  budget_alert_email = var.budget_alert_email
}

module "data" {
  source = "./modules/data"

  table_name = "${var.project_name}-main"
}

module "frontend" {
  count  = var.enable_cloudfront_frontend ? 1 : 0
  source = "./modules/frontend"

  project_name = var.project_name
}

locals {
  frontend_origins = var.enable_cloudfront_frontend ? [
    "https://${module.frontend[0].cloudfront_domain_name}"
  ] : []
  all_cors_origins = distinct(concat(local.frontend_origins, var.extra_cors_origins))
}

module "backend" {
  source = "./modules/backend"

  project_name        = var.project_name
  aws_region          = var.aws_region
  dynamodb_table_name = module.data.table_name
  dynamodb_table_arn  = module.data.table_arn
  lambda_zip_path     = var.lambda_zip_path
  cors_origins        = local.all_cors_origins
  alert_email         = var.budget_alert_email
  sentry_dsn          = var.sentry_dsn

  depends_on = [module.budgets, module.data]
}
