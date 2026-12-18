# WarmthOS — AWS Setup Runbook

This is the deployment runbook for the current topology:

- Vite React frontend on **S3 + CloudFront**
- Unified Node API and Python AI agent on **ECS Fargate behind an ALB**
- **DynamoDB**, **S3**, **Cognito**, **Amazon Location**, **Secrets Manager**,
  **ECR**, and **CloudWatch**

Terraform in `infra/terraform/` provisions the AWS baseline, including the
frontend bucket and CloudFront distribution. The GitHub Actions workflow
validates Terraform, builds/pushes images, updates ECS services, and deploys
the frontend.

## 1. Prerequisites

- AWS account with permissions to create the resources in `infra/terraform/`.
  CloudFront distribution creation requires AWS account verification. If the
  API returns `Your account must be verified before you can add new CloudFront
  resources`, open an AWS Support account-verification case before applying.
- For the CloudFront Free flat-rate plan, verify the account is not on AWS
  Free Tier: `aws freetier get-account-plan-state --region us-east-1` must show
  `accountPlanType: PAID`.
- AWS CLI configured locally (`aws configure` or SSO) for building/pushing
  images and inspecting outputs.
- Terraform `>= 1.6.0`, Docker Desktop, Node 20, and Python 3.11.
- Amazon Bedrock access enabled in your chosen region for
  `global.amazon.nova-2-lite-v1:0` (Amazon Nova 2 Lite through the global
  inference profile). Nova does not require the Anthropic first-time-use form.
  If Bedrock returns `ValidationException: Operation not allowed` or
  `authorizationStatus: NOT_AUTHORIZED` with zero runtime quotas, the account
  has a Bedrock account-level restriction; open an AWS Support case to resolve
  it. Verify with `aws bedrock-runtime converse --model-id
  global.amazon.nova-2-lite-v1:0 --messages '[{"role":"user","content":[{"text":"ping"}]}]'
  --inference-config '{"maxTokens":16}'` before expecting model responses.
- A GitHub repository with Actions enabled.
- No custom domain is required: CloudFront's default `*.cloudfront.net`
  HTTPS URL is used. The ALB itself listens on HTTP port 80 and is reached
  through CloudFront for browser traffic.

## 2. Apply the Terraform baseline

```bash
cd infra/terraform
terraform init
terraform validate
terraform plan -var="internal_service_secret=<strong-random-secret>" -out tfplan
terraform apply tfplan
```

Use a real random value for `internal_service_secret`; it is stored in
Secrets Manager and injected into ECS tasks. Do not commit secrets.

Read the outputs:

```bash
terraform output
terraform output -raw frontend_bucket
terraform output -raw cloudfront_distribution_id
terraform output -raw frontend_url
terraform output -raw api_base_url
terraform output -raw cognito_user_pool_id
terraform output -raw cognito_client_id
terraform output -raw alb_dns_name
terraform output -json ecr_repositories
```

Terraform creates:

- ECS cluster `warmthos-aws` and services `warmthos-api`,
  `warmthos-ai-agent`
- ECR repositories `warmthos-api`, `warmthos-ai-agent`
- ALB with `api` as the default target and `/api/ai*` routed to `ai-agent`
- Frontend S3 bucket, AWS WAF web ACL, and CloudFront distribution
- DynamoDB tables, storage bucket, Cognito, Location, Secrets Manager, IAM,
  and CloudWatch alarms

Note: `force_destroy` is enabled on Terraform S3 buckets for easy
teardown/demo use. Disable it before storing production data.

### 2.1 CloudFront Free flat-rate plan

The distribution already has the required WAF web ACL associated. Terraform
does not manage pricing-plan subscriptions, so subscribe the distribution and
WAF web ACL after `terraform apply`:

```bash
cd infra/terraform
DIST_ARN=$(terraform output -raw cloudfront_distribution_arn)
WAF_ARN=$(terraform output -raw cloudfront_web_acl_arn)
aws pricing-plan-manager create-subscription \
  --region us-east-1 \
  --plan-family CloudFront \
  --plan-tier FREE \
  --resource-arns "$DIST_ARN" "$WAF_ARN"
```

The subscription requires exactly one CloudFront distribution and its
associated WAF web ACL. The Free plan includes 1M requests and 100 GB transfer
per month with no overage charges, but no CloudFront access logs or custom
caching rules. Verify the plan with
`aws pricing-plan-manager list-subscriptions --region us-east-1`.

## 3. Prepare demo users

The login page always shows a **Demo login** box with a button for each role;
a button is enabled when both the role's email and password are configured in
the frontend environment.

For local mode, `infra/localstack/init-aws.sh` seeds demo users in DynamoDB
and `.env.example` contains the matching credentials for these roles:

| Role | Login destination |
|---|---|
| `CITIZEN` | `/citizen` |
| `NGO` | `/ngo` |
| `VOLUNTEER` | `/volunteer` |
| `ADMIN` | `/admin` |

For AWS mode (`VITE_AUTH_MODE=aws`), authentication is handled by Cognito.
Create the demo identities in the Cognito user pool with confirmed accounts
and matching `custom:role` values (`CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`).
The frontend syncs each Cognito identity into DynamoDB on first login via
`POST /api/auth/sync`. Keep demo roles aligned with the backend data you
create for NGO/volunteer/admin scopes.

Demo credentials are baked into the frontend bundle through `VITE_*`
variables. Use dedicated demo accounts only; never use real production
administrator credentials.

## 4. Configure `.env` for local runs

Copy `.env.example` to `.env`. It already includes the local demo credentials
for the LocalStack-seeded accounts (`demo.*@warmthos.local`). Replace the
values if you seed or use different accounts:

```dotenv
VITE_DEMO_CITIZEN_EMAIL=demo.citizen@warmthos.local
VITE_DEMO_CITIZEN_PASSWORD=<demo-password>
VITE_DEMO_NGO_EMAIL=demo.ngo@warmthos.local
VITE_DEMO_NGO_PASSWORD=<demo-password>
VITE_DEMO_VOLUNTEER_EMAIL=demo.volunteer@warmthos.local
VITE_DEMO_VOLUNTEER_PASSWORD=<demo-password>
VITE_DEMO_ADMIN_EMAIL=demo.admin@warmthos.local
VITE_DEMO_ADMIN_PASSWORD=<demo-password>
```

Vite reads root `.env` in development; Docker Compose passes the same values
as build arguments to the frontend image.

## 5. Configure GitHub Actions

The workflow does not apply Terraform automatically. After `terraform apply`,
set the following in GitHub repository settings.

### Secrets

| Name | Value |
|---|---|
| `AWS_REGION` | e.g. `us-east-1` |
| `AWS_ACCOUNT_ID` | Your AWS account ID |
| `AWS_ACCESS_KEY` | Deployment IAM access key |
| `AWS_SECRET_ACCESS_KEY` | Deployment IAM secret key |
| `ECS_CLUSTER` | `warmthos-aws` |
| `FRONTEND_S3_BUCKET` | `terraform output -raw frontend_bucket` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `terraform output -raw cloudfront_distribution_id` |
| `VITE_DEMO_CITIZEN_PASSWORD` | Demo citizen password |
| `VITE_DEMO_NGO_PASSWORD` | Demo NGO password |
| `VITE_DEMO_VOLUNTEER_PASSWORD` | Demo volunteer password |
| `VITE_DEMO_ADMIN_PASSWORD` | Demo admin password |

### Variables

| Name | Value |
|---|---|
| `VITE_API_BASE_URL` | `terraform output -raw api_base_url` |
| `VITE_COGNITO_USER_POOL_ID` | `terraform output -raw cognito_user_pool_id` |
| `VITE_COGNITO_CLIENT_ID` | `terraform output -raw cognito_client_id` |
| `VITE_DEMO_CITIZEN_EMAIL` | Demo citizen email |
| `VITE_DEMO_NGO_EMAIL` | Demo NGO email |
| `VITE_DEMO_VOLUNTEER_EMAIL` | Demo volunteer email |
| `VITE_DEMO_ADMIN_EMAIL` | Demo admin email |

The workflow builds both backend images, updates the ECS services, builds the
frontend with `VITE_API_BASE_URL=https://<cloudfront-domain>/api`, syncs
`frontend/dist` to the frontend bucket, and invalidates CloudFront.

## 6. First deployment

1. Push to `main` or run the **WarmthOS AWS Deployment** workflow manually.
2. Confirm the **test** job passes (API tests, AI tests, frontend build).
3. Confirm **terraform** validation passes.
4. Confirm **deploy** updates both ECS services until stable.
5. Open `terraform output -raw frontend_url` in a browser.
6. Verify `https://<cloudfront-domain>/api/health/services` returns API and
   AI service status.
7. Log in with each configured demo role button and confirm the role lands on
   its dashboard (`/citizen`, `/ngo`, `/volunteer`, `/admin`).

## 7. Verify and troubleshoot

- **CloudFront account verification fails on apply:** the error
  `AccessDenied: Your account must be verified before you can add new
  CloudFront resources` is an AWS account restriction. Open a Support case
  under Account and Billing, wait for verification, then rerun
  `terraform plan` / `terraform apply`. A CloudFront flat-rate plan does not
  bypass this requirement.
- **Bedrock returns `Operation not allowed` / `NOT_AUTHORIZED`:** check
  `aws bedrock get-inference-profile --region ap-south-1
  --inference-profile-identifier global.amazon.nova-2-lite-v1:0` and the
  Bedrock runtime service quotas. If quotas are `0` or every model fails
  Converse with `ValidationException: Operation not allowed`, open an AWS
  Support case for account-level Bedrock access. Amazon Nova does not require
  the Anthropic first-time-use form, but switching models does not bypass the
  account-level restriction.
- **CloudFront returns 502/503 for `/api/*`:** check ECS service health and
  ALB target group health. The ECS tasks must be running and `/health` must
  return 200.
- **Browser shows CORS error:** confirm `CORS_ORIGIN` in ECS task definitions
  matches `https://<cloudfront-domain>` (Terraform sets this automatically)
  and that the browser is using the CloudFront URL, not the ALB URL directly.
- **Login fails after Cognito sign-in:** confirm the Cognito account is
  confirmed and the backend can reach Cognito/DynamoDB from the ECS tasks.
- **Demo buttons disabled:** both `VITE_DEMO_<ROLE>_EMAIL` and
  `VITE_DEMO_<ROLE>_PASSWORD` must be set at frontend build time; rebuild
  the frontend after changing them.
- **AI analysis fails:** confirm `AI_MODE=bedrock`, Bedrock model access in
  the chosen region for `global.amazon.nova-2-lite-v1:0`, and the AI task
  role permissions. The AI service falls back to `mock-fallback` on Bedrock
  errors, so also check the ECS/CloudWatch logs for `bedrock_usage` or
  AccessDenied errors.
- **ALB/ECS logs:** inspect CloudWatch log groups `/warmthos/aws/api` and
  `/warmthos/aws/ai-agent`.

## 8. Cleanup

```bash
cd infra/terraform
terraform destroy -var="internal_service_secret=<same-secret>"
```

Because `force_destroy` is enabled on the S3 buckets, destruction removes
bucket contents; only use that configuration when you intend to tear down
the environment.
