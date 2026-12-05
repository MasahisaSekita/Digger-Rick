# Digger Rick Infrastructure (Phase 3)

Planned modular Terraform configuration for $0 / Free-Tier-safe AWS hosting:
- `modules/budgets/` — `$1` monthly AWS Budget alert guardrail (created first)
- `modules/frontend/` — S3 static bucket + CloudFront CDN
- `modules/backend/` — Backend compute (likely Spring Boot on AWS Lambda, replacing the earlier ASP.NET Core plan) + API Gateway HTTP API
- `modules/data/` — DynamoDB (on-demand / free tier) + Cognito User Pool
