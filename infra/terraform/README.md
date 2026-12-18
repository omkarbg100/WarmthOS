# WarmthOS Terraform (AWS mode)

AWS baseline for the simplified WarmthOS runtime (`api` + `ai-agent` on ECS
Fargate behind an ALB, with the Vite frontend on S3 + CloudFront).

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
terraform plan -out tfplan
terraform apply tfplan
```

Set a real secret before applying:

```bash
terraform apply -var="internal_service_secret=<strong-random-secret>"
```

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

## CloudFront Free flat-rate plan

The CloudFront distribution includes a WAF web ACL so it is compatible with a
CloudFront flat-rate pricing plan. Flat-rate plans require:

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

Populate repository secrets/variables from Terraform outputs and your AWS account:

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
- `force_destroy` is enabled on S3 buckets for demo/teardown convenience;
  disable it for production data.
- Terraform apply is run separately from the GitHub Actions deployment
  workflow; the workflow validates Terraform, updates ECS, and deploys the
  frontend.
- CloudFront uses its default HTTPS domain; no ACM certificate or custom
  domain is required.
