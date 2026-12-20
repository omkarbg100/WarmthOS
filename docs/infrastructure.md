# Infrastructure

## 1. Local runtime

The local stack is `frontend`, `api`, `ai-agent`, and `localstack` (DynamoDB,
S3, Secrets Manager).

- Backend images: `backend/api/Dockerfile` (`node:20-alpine`) and
  `backend/ai-agent/Dockerfile` (`python:3.11-slim`).
- Frontend image: `frontend/Dockerfile` (Vite build → nginx), port 80 in the
  container, published on `FRONTEND_PORT=5173`.
- `docker-compose.yml` runs LocalStack on `4566`, API on `3000`, AI agent on
  `3003`, and the frontend on `5173`.
- `infra/localstack/init-aws.sh` bootstraps DynamoDB tables/GSIs, the S3
  buckets, and the Secrets Manager secret.
- `docker-compose.aws.yml` overrides the same containers to run against real
  AWS (LocalStack disabled, `APP_ENV=aws`, empty AWS endpoints).
- Vite reads root `.env` (`envDir: '..'`). Docker build arguments pass
  `VITE_*` values into the frontend image.

## 2. AWS Terraform baseline (`infra/terraform/`)

Files: `main.tf`, `frontend.tf`, `dynamodb.tf`, `variables.tf`, `outputs.tf`,
and `README.md`. Terraform requires `>= 1.6.0` and AWS provider `~> 5.0`.

```bash
cd infra/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan -var="aws_region=ap-south-1" \
  -var="internal_service_secret=<strong-random-secret>" -out tfplan
terraform apply tfplan
```

Variables: `project` (`warmthos`), `environment` (`aws`),
`aws_region` (Terraform default `us-east-1`; the deployed stack uses
`ap-south-1`, so pass `-var="aws_region=ap-south-1"`), and
`internal_service_secret` (sensitive; set a real random value for deployment).

### Current deployed resources (verified 2026-12-19)

The Terraform configuration was applied locally with `AWS_PROFILE=warmthos`:

| Output / resource | Current value |
|---|---|
| Region | `ap-south-1` |
| Live frontend | `https://<cloudfront-domain>` |
| API base | `https://<cloudfront-domain>/api` |
| CloudFront distribution | `<cloudfront-distribution-id>` (WAF `warmthos-aws-frontend` attached) |
| ALB DNS | Private to CloudFront (not published; use `terraform output -raw alb_dns_name` locally) |
| ECS cluster / services | `warmthos-aws` / `warmthos-api`, `warmthos-ai-agent` (1/1 each) |
| Cloud Map | Private namespace `warmthos-aws.local`; `api.warmthos-aws.local:3000`, `ai-agent.warmthos-aws.local:3003` |
| ECR images | `warmthos-api` and `warmthos-ai-agent`; ECS task definitions use `:latest`, and the workflow also pushes commit-tagged images |
| Cognito | pool `<cognito-user-pool-id>`, client `<cognito-app-client-id>` |
| Demo data | 12 NGOs, 19 volunteers, 39 inventory rows, 7 relief requests, 4 users |

Operational state: CloudFront serves the SPA and `/api/*` to the ALB; WAF is
active; the ALB accepts TCP 80 only from CloudFront's origin-facing prefix
list; both ECS services are stable, registered in Cloud Map, and ALB targets
are healthy. The CloudFront Free flat-rate plan is not subscribed. Deployed
tasks run `AI_MODE=bedrock`, and stored recommendations show model
`global.amazon.nova-2-lite-v1:0`; the grounded `mock-fallback` is used only on
Bedrock errors or throttling.

### Provisioned resources

- **Networking:** VPC with DNS support and hostnames enabled, public/private
  subnets in two AZs, internet gateway, one NAT gateway, ALB security group
  (TCP 80 ingress only from CloudFront's managed origin-facing prefix list),
  and ECS security group.
- **Load balancing:** Application Load Balancer (`aws_lb.this`) with HTTP
  listener on port 80, target groups for `api` (`/health`) and `ai-agent`
  (`/health`), default route to `api`, and listener rule `/api/ai` +
  `/api/ai/*` to `ai-agent`.
- **Service discovery:** Cloud Map private DNS namespace `warmthos-aws.local`
  with services `api` and `ai-agent`; ECS services register task instances and
  use Cloud Map names for internal URLs.
- **Compute:** ECS Fargate cluster `warmthos-aws`; two services and task
  definitions (`api`, `ai-agent`); CloudWatch log groups
  `/warmthos/aws/api` and `/warmthos/aws/ai-agent`. Task definitions set
  `APP_ENV=aws`, `NODE_ENV=production`, `AUTH_MODE=aws`, `AI_MODE=bedrock`,
  `CORS_ORIGIN`/`FRONTEND_URL` to the CloudFront URL, Cloud Map service URLs,
  table names, bucket name, Location resources, Cognito settings, and the
  Bedrock model ID. `INTERNAL_SERVICE_SECRET` is injected from Secrets
  Manager via the task execution role.
- **Registry:** ECR repositories `warmthos-api` and `warmthos-ai-agent`.
- **Frontend hosting (`frontend.tf`):** private S3 bucket
  `warmthos-aws-frontend-<account-id>`, bucket public-access block, SSE-S3,
  CloudFront Origin Access Control, and a CloudFront distribution. Default
  `/*` serves S3 with HTTPS redirect; a CloudFront Function rewrites SPA
  routes to `/index.html` while leaving API 403/404 responses untouched.
  Ordered behavior `/api/*` forwards to the ALB with caching disabled and all
  viewer headers/query/cookies forwarded. An AWS WAF web ACL in `us-east-1`
  (`warmthos-aws-frontend`) with one IP rate-based rule is associated with the
  distribution, keeping it eligible for CloudFront flat-rate plans. The default
  CloudFront certificate is used; no custom domain or ACM certificate is
  required.
- **Data:** DynamoDB tables and GSIs in `dynamodb.tf` (users, NGOs,
  volunteers, relief requests, inventory, inventory history, recommendations,
  assignments, audit logs, notifications, processed events). All tables use
  on-demand capacity, SSE, and PITR; processed events have TTL on `expiresAt`.
  A single S3 storage bucket (`warmthos-aws-storage`) has public access
  blocked, SSE-S3, versioning, and CORS for uploads.
- **Identity & location:** Cognito user pool + web client; Amazon Location
  place index and route calculator.
- **Secrets:** `warmthos-aws/app-secrets` stores
  `INTERNAL_SERVICE_SECRET`; the ECS task execution role can read it.
- **Monitoring:** `infra/monitoring/alarms.tf` creates ALB 5xx alarms and
  CloudWatch log metric filters/alarms for `ERROR` entries in the service log
  groups.

### Terraform outputs

- `alb_dns_name`
- `ecr_repositories`
- `cognito_user_pool_id`, `cognito_client_id`
- `app_secrets_arn`
- `frontend_bucket`
- `cloudfront_distribution_id`, `cloudfront_distribution_arn`
- `cloudfront_web_acl_arn`
- `frontend_url`
- `api_base_url`

## 3. IAM

- `infra/iam/api.json` grants the API task role DynamoDB, S3, Location, log,
  and X-Ray permissions.
- `infra/iam/ai-agent.json` grants the AI task role Bedrock, log, and X-Ray
  permissions.
- Terraform creates per-service ECS task roles and a shared task execution
  role; the execution role reads the app secret.
- Before production, further scope IAM resources (for example Location and
  CloudWatch Logs ARNs) and avoid wildcard resources where possible.

## 4. Secrets

- `.env.example` (local) and `.env.aws.example` (AWS) are templates; never
  commit real values.
- Terraform creates the app secret and injects
  `INTERNAL_SERVICE_SECRET` into ECS tasks. Other configuration is supplied
  through task environment variables.
- LocalStack Secrets Manager is available for local runs, though local docker
  compose primarily uses `.env` values.

## 5. Monitoring

- CloudWatch logs for API and AI agent with structured JSON output and
  correlation IDs.
- Alarms: ALB target 5xx, ALB-generated 5xx, and error-log metric filters per
  service log group.
- Health endpoints: `/health` for API and AI; `/api/health/services` for
  public sanitized dependency status (no service URLs); and
  `/api/admin/system/health` for the admin-only live AI probe reporting
  reachability, mode, and environment without URLs.
- X-Ray support exists in code behind `ENABLE_XRAY`; Terraform does not run
  an X-Ray daemon sidecar, so it is disabled by default.
- Automated checks: API tests, AI tests, frontend build, local Docker health
  checks, and E2E scripts.
- Live deployment checks (2026-12-17, networking/health rechecked
  2026-12-19): frontend `/`, `/login`, `/favicon.svg`, and hashed JS/CSS assets
  returned 200 through CloudFront; `/api/health/services` returned 200; direct
  ALB access timed out as expected; CORS preflight returned 204; public
  shelters loaded; Cognito auth/sync worked for the demo accounts; ECS
  services were steady at 1/1 and registered in Cloud Map; and
  `/api/admin/system/health` reported API `UP` with the AI service reachable.
- Current AI state: deployed tasks run `AI_MODE=bedrock`; live stored
  recommendations show model `global.amazon.nova-2-lite-v1:0`. The grounded
  `mock-fallback` is used only when Bedrock calls fail or throttle.

## 6. CI/CD (`.github/workflows/`)

### `deploy.yml`

The workflow is configured with the repository secrets and variables below,
including a dedicated least-privilege IAM user (`warmthos-github-deploy`).
Terraform apply is still run separately from the workflow.

- Trigger: push to `main`, or manual `workflow_dispatch`.
- `test`: Node 20 API tests, Python 3.11 AI tests, frontend production build
  with `VITE_AUTH_MODE=aws` and configured `VITE_*` values.
- `terraform`: `terraform init -backend=false` and `terraform validate`.
- `deploy`: configures AWS credentials, logs into ECR, builds/pushes
  `warmthos-api` and `warmthos-ai-agent` (`:$SHA` and `:latest`), updates both
  ECS services and waits for stability, then builds the frontend with
  `VITE_API_BASE_URL`, syncs `frontend/dist` to S3 with `--delete`, and
  invalidates CloudFront.

Required GitHub secrets (the current stack's region is `ap-south-1`):

- `AWS_REGION` (set to `ap-south-1` for this stack)
- `AWS_ACCOUNT_ID`, `AWS_ACCESS_KEY`, `AWS_SECRET_ACCESS_KEY`
- `ECS_CLUSTER` (`warmthos-aws`)
- `FRONTEND_S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`
- Optional demo passwords: `VITE_DEMO_CITIZEN_PASSWORD`,
  `VITE_DEMO_NGO_PASSWORD`, `VITE_DEMO_VOLUNTEER_PASSWORD`,
  `VITE_DEMO_ADMIN_PASSWORD`

Required GitHub variables:

- `VITE_API_BASE_URL=https://<cloudfront-domain>/api`
- `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`
- Optional demo emails: `VITE_DEMO_CITIZEN_EMAIL`, `VITE_DEMO_NGO_EMAIL`,
  `VITE_DEMO_VOLUNTEER_EMAIL`, `VITE_DEMO_ADMIN_EMAIL`

Terraform apply is intentionally run separately from this workflow. The
workflow validates Terraform but does not apply it.

### `deployment_docker.yml`

Optional manual workflow for VPS deployment using Docker Compose over SSH.
Requires `.env` on the server and `DOCKER_*` / SSH secrets.

## 7. Documentation and diagrams

- Architecture diagram source: `WarmthOS_AWS_Architecture (2).drawio` in the
  repository root.
- Docs index: [`docs/README.md`](./README.md).
- Deployment runbook: [`aws-setup.md`](./aws-setup.md).
- Historical multi-service implementation notes are marked as historical in
  [`remaining-work.md`](./remaining-work.md) and should not be used as the
  current deployment contract.
