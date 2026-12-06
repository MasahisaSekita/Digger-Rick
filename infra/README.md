# Digger Rick Infrastructure (Phase 3)

Modular Terraform configuration for **$0 / Free-Tier-safe** AWS hosting:

- `modules/budgets/` — `$1` monthly AWS Budget guardrail (email alerts at 80% actual & 100% forecasted)
- `modules/data/` — DynamoDB single-table (`PK` / `SK` + `GSI1`) provisioned at `5 RCU / 5 WCU` (within AWS Always Free 25 RCU/WCU tier)
- `modules/backend/` — Java 21 AWS Lambda (`StreamLambdaHandler`) + API Gateway HTTP API v2 (`$default` route) + auto-generated `DIGGER_AUTH_SECRET`
- `modules/frontend/` — Optional S3 static bucket + CloudFront CDN with OAC (set `enable_cloudfront_frontend = false` if hosting `apps/web` on Vercel instead)

## Quick Deploy Steps

1. Build the Lambda deployment zip (`apps/api/target/digger-rick-api-lambda.zip`):
   ```powershell
   $env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
   cd apps/api
   .\mvnw.cmd package
   ```
2. Configure Terraform variables:
   ```powershell
   cd ..\infra
   Copy-Item terraform.tfvars.example terraform.tfvars
   # Edit terraform.tfvars: set budget_alert_email (and extra_cors_origins if using Vercel)
   ```
3. Apply Terraform:
   ```powershell
   terraform init
   terraform apply
   ```
4. Build & deploy `apps/web` pointed at `terraform output -raw api_endpoint`:
   - **Option A — S3 + CloudFront**:
     ```powershell
     $api = terraform -chdir=infra output -raw api_endpoint
     $bucket = terraform -chdir=infra output -raw frontend_bucket_name
     $dist = terraform -chdir=infra output -raw cloudfront_distribution_id

     $env:VITE_API_BASE_URL = $api
     npm --prefix apps/web run build
     aws s3 sync apps/web/dist "s3://$bucket" --delete
     aws cloudfront create-invalidation --distribution-id $dist --paths "/*"
     ```
   - **Option B — Vercel**:
     Set `VITE_API_BASE_URL` in Vercel Project Settings -> Environment Variables to `api_endpoint`, add your Vercel URL to `extra_cors_origins` in `infra/terraform.tfvars` (and re-run `terraform apply`), then deploy.
