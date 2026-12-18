# WarmthOS Terraform (AWS mode)

AWS baseline for the simplified WarmthOS runtime (`api` + `ai-agent` on ECS
Fargate behind an ALB, with the Vite frontend on S3 + CloudFront + AWS WAF).

## Current deployment

The baseline is applied in **ap-south-1** and serving
**https://<cloudfront-domain>** (API base
`https://<cloudfront-domain>/api`).

- CloudFront distribution `<cloudfront-distribution-id>` with WAF web ACL
  `warmthos-aws-frontend` attached
- ALB `warmthos-aws-alb-419372916.ap-south-1.elb.amazonaws.com`
- ECS cluster `warmthos-aws` with `warmthos-api` and `warmthos-ai-agent` at
  1/1 healthy tasks
- Cognito pool `<cognito-user-pool-id>`, client `<cognito-app-client-id>`
- Seeded demo data: 12 NGOs, 19 volunteers, 39 inventory rows, 7 relief
  requests, 4 user rows

The release was applied locally with `AWS_PROFILE=warmthos`; GitHub Actions
was not used. See [docs/aws-setup.md](../../docs/aws-setup.md) for the full
runbook and current operational caveats (including zero Bedrock runtime quotas
and no CloudFront flat-rate subscription).

## Provisioned resources

- VPC with public/private subnets, NAT gateway, ALB and ECS security groups
- Application Load Balancer with target groups for `api` and `ai-agent`
- ECS Fargate cluster, task definitions and services (`api`, `ai-agent`)
- ECR repositories and CloudWatch log groups
- S3 + CloudFront frontend hosting with `/api/*` forwarded to the ALB and a
  CloudFront Function for SPA route rewrites
- AWS WAF web ACL in `us-east-1` associated with the CloudFront distribution
  (one IP rate-based rule)
- DynamoDB tables and GSIs, S3 storage bucket, Cognito, Amazon Location,
  Secrets Manager, ECR and IAM roles
- CloudWatch alarms for ALB 5xx and service error logs

## Routing

- Browser: `https://<cloudfront-domain>` → S3 frontend
- Browser API calls: `https://<cloudfront-domain>/api/*` → ALB → `api`
- ALB `/api/ai/*` → `ai-agent`; all other ALB paths → `api`
- Internal API → AI calls use `AI_SERVICE_URL=http://<alb-dns>` and
  `x-internal-secret`; AI → API tools use `AUTH_SERVICE_URL` /
  `RELIEF_SERVICE_URL` on the same ALB

## Usage

```bash
cd infra/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan \
  -var="aws_region=ap-south-1" \
  -var="internal_service_secret=<strong-random-secret>" \
  -out tfplan
terraform apply tfplan
```

The Terraform default region is `us-east-1`; pass
`-var="aws_region=ap-south-1"` for the current deployment. Set a real random
secret for `internal_service_secret`; it is stored in Secrets Manager and
injected into ECS tasks. Do not commit secrets.

Read outputs after apply:

```bash
terraform output
terraform output -raw frontend_bucket
terraform output -raw cloudfront_distribution_id
terraform output -raw cloudfront_distribution_arn
terraform output -raw cloudfront_web_acl_arn
terraform output -raw frontend_url
terraform output -raw api_base_url
```

## CloudFront Free flat-rate plan (optional; not subscribed currently)

The CloudFront distribution includes a WAF web ACL so it is compatible with a
CloudFront flat-rate pricing plan. The current deployment did not subscribe
to a flat-rate plan (`aws pricing-plan-manager list-subscriptions --region
us-east-1` returned no subscriptions), so CloudFront is billed pay-as-you-go.
Flat-rate plans require:

- an AWS account that is not using AWS Free Tier;
- exactly one CloudFront distribution and its associated WAF web ACL in the
  subscription.

Terraform does not manage CloudFront pricing-plan subscriptions (AWS provider
5.x has no pricing-plan resource). After the distribution exists, subscribe it
with the AWS CLI:

```bash
DIST_ARN=$(terraform output -raw cloudfront_distribution_arn)
WAF_ARN=$(terraform output -raw cloudfront_web_acl_arn)
aws pricing-plan-manager create-subscription \
  --region us-east-1 \
  --plan-family CloudFront \
  --plan-tier FREE \
  --resource-arns "$DIST_ARN" "$WAF_ARN"
```

The Free plan is `$0/month`, includes 1M requests and 100 GB transfer per
month with no overage charges, and does not include CloudFront access logs or
custom caching rules. Do not create the subscription until the distribution
has been created successfully.

## GitHub Actions configuration

The current deployment was done manually with the AWS CLI, not this workflow.
For future automated deployments, populate repository secrets/variables from
Terraform outputs and your AWS account (`AWS_REGION=ap-south-1` for the
current stack):

Secrets: `AWS_REGION`, `AWS_ACCOUNT_ID`, `AWS_ACCESS_KEY`,
`AWS_SECRET_ACCESS_KEY`, `ECS_CLUSTER` (`warmthos-aws`),
`FRONTEND_S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`.

Variables: `VITE_API_BASE_URL=https://<cloudfront-domain>/api`,
`VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`.

Demo login (optional, demo accounts only):

- Variables: `VITE_DEMO_CITIZEN_EMAIL`, `VITE_DEMO_NGO_EMAIL`,
  `VITE_DEMO_VOLUNTEER_EMAIL`, `VITE_DEMO_ADMIN_EMAIL`
- Secrets: `VITE_DEMO_CITIZEN_PASSWORD`, `VITE_DEMO_NGO_PASSWORD`,
  `VITE_DEMO_VOLUNTEER_PASSWORD`, `VITE_DEMO_ADMIN_PASSWORD`

Notes:
- Redis, SQS, SNS, Step Functions, EventBridge, and the old 7-service
  topology are no longer part of the runtime.
- Current backend task definitions use ECR tag `latest` (the same images are
  also tagged `7f53d44`). The later frontend demo-seed UI commit is not in the
  live S3 build; rebuild, sync, and invalidate CloudFront when you want it
  deployed.
- Current Nova 2 Lite Bedrock runtime quotas are zero in the account. The AI
  agent is reachable and configured for Bedrock but uses `mock-fallback`
  grounded responses until quotas are increased.
- `force_destroy` is enabled on S3 buckets for demo/teardown convenience;
  disable it for production data.
- The current frontend bucket contains an unrelated preserved object, so avoid
  `aws s3 sync --delete` unless the bucket contains only frontend assets.
- Terraform apply is run separately from the GitHub Actions deployment
  workflow; the workflow validates Terraform, updates ECS, and deploys the
  frontend.
- CloudFront uses its default HTTPS domain; no ACM certificate or custom
  domain is required. The current deployment has no CloudFront flat-rate
  subscription.
