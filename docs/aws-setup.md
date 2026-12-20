# WarmthOS — AWS Setup Runbook

This is the deployment runbook for the current topology:

- Vite React frontend on **S3 + CloudFront**
- Unified Node API and Python AI agent on **ECS Fargate behind an ALB**
- **DynamoDB**, **S3**, **Cognito**, **Amazon Location**, **Secrets Manager**,
  **ECR**, and **CloudWatch**

Terraform in `infra/terraform/` provisions the AWS baseline, including the
frontend bucket, CloudFront distribution, AWS WAF web ACL, Cloud Map private
DNS, and CloudFront-restricted ALB ingress. The GitHub Actions workflow
validates Terraform, builds/pushes images, updates ECS services, and deploys
the frontend; Terraform apply is still run separately.

## 0. Current deployed environment

The stack is live in **ap-south-1** and was verified on 2026-12-17, with
networking and health changes rechecked on 2026-12-19.

| Item | Current value |
|---|---|
| Live frontend | https://<cloudfront-domain> |
| API base | https://<cloudfront-domain>/api |
| CloudFront distribution | `<cloudfront-distribution-id>` (AWS WAF attached) |
| ALB DNS | Private to CloudFront (not published; use `terraform output -raw alb_dns_name` locally) |
| ECS cluster | `warmthos-aws` |
| ECS services | `warmthos-api` and `warmthos-ai-agent`, both 1/1 healthy |
| Internal DNS | Cloud Map private namespace `warmthos-aws.local`: `api.warmthos-aws.local:3000`, `ai-agent.warmthos-aws.local:3003` |
| Deployed backend images | ECR repositories `warmthos-api` and `warmthos-ai-agent`; task definitions run `:latest`, and the workflow also pushes commit-tagged images |
| Cognito | user pool `<cognito-user-pool-id>`, app client `<cognito-app-client-id>` |
| Demo accounts | `demo.citizen@example.com`, `demo.ngo@example.com`, `demo.volunteer@example.com`, `demo.admin@example.com` |
| Seeded data | 12 verified NGOs, 19 volunteer profiles, 39 inventory rows, 7 relief requests, 4 user rows |

The deployed Cognito demo accounts are confirmed and email-verified; their
passwords are supplied through GitHub Actions secrets and are not stored in the
repository. Verification passed
for `/`, `/login`, `/favicon.svg`, JS/CSS assets, `/api/health/services`, CORS
preflight, public shelters, Cognito login/sync for the demo roles, and
`/api/admin/system/health` (API `UP`, AI reachable with mode and environment).
Public health omits service URLs, and the admin probe performs a live AI
`/health` check over Cloud Map private DNS.

Current operational notes:

- **Bedrock:** deployed tasks run `AI_MODE=bedrock` with
  `global.amazon.nova-2-lite-v1:0`; live stored recommendations confirm
  model-generated output. If Bedrock calls are throttled or fail, the AI
  service returns its grounded deterministic `mock-fallback` response.
- **CloudFront pricing plan:** the Free flat-rate plan is **not subscribed**;
  the distribution is billed pay-as-you-go. Section 2.1 is optional.
- **Frontend revision:** the live SPA includes the favicon/brand-mark and
  demo-login UI; releases rebuild and deploy it through `deploy.yml`.
- **Deployment path:** GitHub Actions is configured with the repository
  secrets/variables and a dedicated least-privilege IAM user. Terraform apply
  is still run separately from the workflow.

## 1. Prerequisites

- AWS account with permissions to create the resources in `infra/terraform/`.
  CloudFront distribution creation requires AWS account verification. If the
  API returns `Your account must be verified before you can add new CloudFront
  resources`, open an AWS Support account-verification case before applying.
- Optional, for the CloudFront Free flat-rate plan: verify the account is not
  on AWS Free Tier with `aws freetier get-account-plan-state --region us-east-1`
  (`accountPlanType: PAID`). The current deployment has no pricing-plan
  subscription and uses standard pay-as-you-go CloudFront billing.
- AWS CLI configured locally (`aws configure` or SSO) for building/pushing
  images and inspecting outputs.
- Terraform `>= 1.6.0`, Docker Desktop, Node 20, and Python 3.11.
- Amazon Bedrock access and non-zero runtime quotas in your chosen region for
  `global.amazon.nova-2-lite-v1:0` (Amazon Nova 2 Lite through the global
  inference profile). Nova does not require the Anthropic first-time-use form.
  If Bedrock returns `ValidationException: Operation not allowed` or
  `authorizationStatus: NOT_AUTHORIZED`, the account has a Bedrock account-level
  restriction; open an AWS Support case. If the inference profile is `ACTIVE`
  but `aws service-quotas` shows 0 RPM/TPM and `Converse` returns
  `ThrottlingException: Too many tokens per day`, open a Service Quotas
  increase request for Nova 2 Lite global cross-region throughput in the
  deployment region. Verify with `aws bedrock-runtime converse --region
  ap-south-1 --model-id global.amazon.nova-2-lite-v1:0 --messages
  '[{"role":"user","content":[{"text":"ping"}]}]' --inference-config
  '{"maxTokens":16}'` before expecting model responses.
- A GitHub repository with Actions enabled and the deployment secrets and
  variables from Section 5 configured.
- No custom domain is required: CloudFront's default `*.cloudfront.net`
  HTTPS URL is used. The ALB listens on HTTP port 80 and its security group
  allows TCP 80 only from CloudFront's origin-facing prefix list; direct
  public ALB access is blocked.

## 2. Apply the Terraform baseline

```bash
cd infra/terraform
terraform init
terraform validate
terraform plan \
  -var="aws_region=ap-south-1" \
  -var="internal_service_secret=<strong-random-secret>" \
  -out tfplan
terraform apply tfplan
```

The Terraform variable default is `us-east-1`; pass
`-var="aws_region=ap-south-1"` to match the current deployment. Use a real
random value for `internal_service_secret`; it is stored in Secrets Manager
and injected into ECS tasks. Do not commit secrets.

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
- ALB with `api` as the default target, `/api/ai*` routed to `ai-agent`, and
  ingress restricted to CloudFront's origin-facing prefix list on TCP 80
- Cloud Map private DNS namespace `warmthos-aws.local` with services `api`
  and `ai-agent`, registered by the ECS services and used for internal URLs
- Frontend S3 bucket, AWS WAF web ACL, and CloudFront distribution
- DynamoDB tables, storage bucket, Cognito, Location, Secrets Manager, IAM,
  and CloudWatch alarms

Note: `force_destroy` is enabled on Terraform S3 buckets for easy
teardown/demo use. Disable it before storing production data.

### 2.1 CloudFront Free flat-rate plan (optional)

The distribution already has the required WAF web ACL associated. The current
deployment did **not** subscribe to a flat-rate plan
(`aws pricing-plan-manager list-subscriptions --region us-east-1` returned no
subscriptions), so CloudFront is billed pay-as-you-go. Terraform does not
manage pricing-plan subscriptions. To opt into the Free plan, subscribe the
distribution and WAF web ACL after `terraform apply`:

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
using the local-only `VITE_DEMO_*` values from `.env`:

| Role | Login destination |
|---|---|
| `CITIZEN` | `/citizen` |
| `NGO` | `/ngo` |
| `VOLUNTEER` | `/volunteer` |
| `ADMIN` | `/admin` |

The deployed AWS demo accounts use the same role destinations:

| Role | Cognito email | Password source |
|---|---|---|
| `CITIZEN` | `demo.citizen@example.com` | GitHub secret or local `.env` |
| `NGO` | `demo.ngo@example.com` | GitHub secret or local `.env` |
| `VOLUNTEER` | `demo.volunteer@example.com` | GitHub secret or local `.env` |
| `ADMIN` | `demo.admin@example.com` | GitHub secret or local `.env` |

These accounts are confirmed and email-verified in the deployed Cognito pool.
Set the corresponding `VITE_DEMO_*` variables at frontend build time if you
use different accounts.

For AWS mode (`VITE_AUTH_MODE=aws`), authentication is handled by Cognito.
Create the demo identities in the Cognito user pool with confirmed accounts
and matching `custom:role` values (`CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`).
The frontend syncs each Cognito identity into DynamoDB on first login via
`POST /api/auth/sync`. Keep demo roles aligned with the backend data you
create for NGO/volunteer/admin scopes.

For a ready-made AWS demo dataset (12 verified NGOs across Delhi, Noida,
Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Pune and Jaipur with their
programmes and stock inventory, 19 city volunteer profiles, and user rows with
NGO scope linked to the Cognito accounts), run the seed script after the stack
and demo Cognito users exist:

```bash
AWS_PROFILE=<profile> AWS_REGION=ap-south-1 USER_POOL_ID=<user-pool-id> \
  ./infra/scripts/seed-aws-demo-data.sh
```

The script has been run in the current deployment; DynamoDB contains 12 NGO
records, 19 volunteer records, 39 inventory rows, 7 relief requests, and 4 user
rows. It looks up the `sub` of `demo.ngo@example.com`,
`demo.volunteer@example.com`, and `demo.admin@example.com` in the pool and
upserts the demo DynamoDB items (idempotent). Override `NGO_EMAIL`,
`VOLUNTEER_EMAIL`, `ADMIN_EMAIL`, or the `*_TABLE` variables if your demo
accounts or table names differ.

Demo credentials are baked into the frontend bundle through `VITE_*`
variables. Use dedicated demo accounts only; never use real production
administrator credentials.

## 4. Configure `.env` for local runs

Copy `.env.example` to `.env`, then set local-only passwords for the
LocalStack-seeded accounts (`demo.*@warmthos.local`) and generate
`JWT_SECRET`/`INTERNAL_SERVICE_SECRET` with `openssl rand -hex 32`. Never
commit these values; the repository templates leave them empty.

```dotenv
VITE_DEMO_CITIZEN_EMAIL=demo.citizen@warmthos.local
VITE_DEMO_CITIZEN_PASSWORD=
VITE_DEMO_NGO_EMAIL=demo.ngo@warmthos.local
VITE_DEMO_NGO_PASSWORD=
VITE_DEMO_VOLUNTEER_EMAIL=demo.volunteer@warmthos.local
VITE_DEMO_VOLUNTEER_PASSWORD=
VITE_DEMO_ADMIN_EMAIL=demo.admin@warmthos.local
VITE_DEMO_ADMIN_PASSWORD=
```

Vite reads root `.env` in development; Docker Compose passes the same values
as build arguments to the frontend image.

## 5. Configure GitHub Actions

The workflow validates Terraform but does not apply it automatically. The
repository secrets and variables below are configured for the current stack;
the deployment IAM user is `warmthos-github-deploy`, scoped to ECR push, ECS
service updates, frontend S3 sync, and CloudFront invalidation. After a fresh
`terraform apply`, update these values in GitHub repository settings.

### Secrets

| Name | Value |
|---|---|
| `AWS_REGION` | Deployment region, e.g. `ap-south-1` (current deployment) |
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

The workflow builds both backend images, pushes `:$SHA` and `:latest`, updates
the ECS services and waits for stability, builds the frontend with
`VITE_API_BASE_URL=https://<cloudfront-domain>/api`, syncs `frontend/dist` to
the frontend bucket with `--delete`, and invalidates CloudFront.

## 6. Deployment

### 6.1 Manual deployment (fallback)

Use this only if GitHub Actions is unavailable; run it with
`AWS_PROFILE=warmthos` and `AWS_REGION=ap-south-1`:

1. Apply the saved Terraform plan: `AWS_PROFILE=warmthos terraform apply tfplan`
   (from `infra/terraform`).
2. Build and push the `warmthos-api` and `warmthos-ai-agent` images to their
   ECR repositories, tagged with the source revision and `latest` (task
   definitions reference `:latest`).
3. Force new ECS deployments and wait for both services to become stable:

   ```bash
   AWS_PROFILE=warmthos aws ecs update-service --cluster warmthos-aws \
     --service warmthos-api --force-new-deployment --region ap-south-1
   AWS_PROFILE=warmthos aws ecs update-service --cluster warmthos-aws \
     --service warmthos-ai-agent --force-new-deployment --region ap-south-1
   ```

4. Build the frontend with
   `VITE_API_BASE_URL=https://<cloudfront-domain>/api` and the Cognito/demo
   `VITE_*` settings, then sync `frontend/dist` to the frontend bucket:

   ```bash
   AWS_PROFILE=warmthos aws s3 sync frontend/dist s3://<frontend-bucket>/ \
     --delete --region ap-south-1
   ```

5. Invalidate CloudFront:

   ```bash
   AWS_PROFILE=warmthos aws cloudfront create-invalidation \
     --distribution-id <distribution-id> --paths '/*' --region us-east-1
   ```

6. Run the smoke checks in Section 7.

### 6.2 GitHub Actions deployment (primary)

1. Push to `main` or run the **WarmthOS AWS Deployment** workflow manually.
2. Confirm the **test** job passes (API tests, AI tests, frontend build).
3. Confirm **terraform** validation passes.
4. Confirm **deploy** updates both ECS services until stable.
5. Open `terraform output -raw frontend_url` in a browser.
6. Verify `https://<cloudfront-domain>/api/health/services` returns API and
   sanitized AI service status without service URLs.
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
  Bedrock runtime service quotas. If every model fails `Converse` with
  `ValidationException: Operation not allowed`, open an AWS Support case for
  account-level Bedrock access. Amazon Nova does not require the Anthropic
  first-time-use form, but switching models does not bypass an account-level
  restriction.
- **Bedrock returns `ThrottlingException: Too many tokens per day`:** the
  inference profile can be `ACTIVE` while runtime quotas are too low. Review
  Service Quotas for Bedrock global cross-region Nova 2 Lite inference and
  request an increase; while throttled, the AI service uses `mock-fallback`
  grounded responses.
- **CloudFront returns 502/503 for `/api/*`:** check ECS service health, ALB
  target group health, and that the ALB security group still allows TCP 80
  from `com.amazonaws.global.cloudfront.origin-facing`. The ECS tasks must be
  running and `/health` must return 200.
- **Internal AI calls fail:** confirm both ECS services are registered in
  Cloud Map under `warmthos-aws.local`, the task definitions use
  `http://api.warmthos-aws.local:3000` and
  `http://ai-agent.warmthos-aws.local:3003`, and VPC DNS support/hostnames are
  enabled. A direct ALB request timing out is expected.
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
terraform destroy \
  -var="aws_region=ap-south-1" \
  -var="internal_service_secret=<same-secret>"
```

Because `force_destroy` is enabled on the S3 buckets, destruction removes
bucket contents; only use that configuration when you intend to tear down
the environment.
