# Infrastructure

## 1. Containers

**Backend Dockerfiles** per service; Node `node:20-alpine`; Python
`python:3.11-slim`. Frontend multi-stage Vite → nginx; `nginx.conf`
SPA fallback; container port 80; compose `FRONTEND_PORT=5173`. Gateway
+ services `EXPOSE`. Healthchecks per service (`wget`/`curl`/Python
urllib). `.dockerignore`. Docker Compose `env_file`. Node >=20 local;
Node >=22 recommended by AWS SDK; CI Node 20.

**Local stack:** LocalStack 3.8 `SERVICES=dynamodb,s3,sqs,sns,stepfunctions,
events,secretsmanager`; `infra/localstack/init-aws.sh` mounted at
`/etc/localstack/init/ready.d/`; Redis 7 appendonly. `docker-compose.yml`
10 services; `docker-compose.aws.yml`; volumes `localstack-data`,
`redis-data`. Per-service `AWS_ENDPOINT_URL=http://localstack:4566`;
`S3_PUBLIC_ENDPOINT=http://localhost:4566`; `SQS_*` queue URLs;
`REDIS_URL=redis://redis:6379`. Frontend build
args `VITE_*`. Local CORS `*` on S3 buckets. `init-aws.sh` does **not**
currently create EventBridge scheduled rules or Step Functions state
machine in LocalStack; Step Functions support in LocalStack depends on
profile; AWS mode uses real Step Functions.

## 2. AWS Terraform baseline (`infra/terraform/`)

> **Optional.** [`aws-setup.md`](./aws-setup.md) is the primary, AWS-Console-only
> deployment runbook and does not require Terraform. This section documents the
> equivalent infrastructure-as-code baseline for reference/automation only.

**Modules:** `main.tf`, `dynamodb.tf`, `variables.tf`, `outputs.tf`,
`README.md`. Terraform `~> 5.0`, `>= 1.6.0`. `project=warmthos`,
`environment`, `aws_region`, `internal_service_secret`. `terraform init /
fmt / validate / plan -out tfplan / apply tfplan`.

**Provisioned:**

- **Networking:** VPC, public subnets, internet gateway, route tables,
  ALB security group + ECS security group, **Application Load Balancer**,
  target groups, listener, listener rules (`lb_routes` incl.
  `/api/auth`,`/internal/auth`,`/api/relief`,`/internal/relief`,`/api/ai`,
  `/api/admin`,`/internal/admin`,`/api/notifications`, gateway `/api`,
  `/health`); `/api/health/services`. HTTPS in production must be added
  (baseline `aws_lb_listener.http`; TLS termination remaining); no WAF.
- **Compute:** ECS Fargate cluster; **7 services** `gateway`, `auth`,
  `relief-core`, `ai-agent`, `admin-audit`, `notification`,
  `workflow-runner`; CPU/memory; `PORT`; task execution role + per-service
  task roles; **ECR** repo per service; CloudWatch log group per service;
  `AI_MODE=bedrock`; `APP_ENV=aws`;
  `BEDROCK_MODEL_ID=anthropic.claude-3-5-sonnet-20240620-v1:0`;
  `BEDROCK_GUARDRAIL_*` passed through when set; `LOCATION_*`; Cognito;
  DynamoDB; S3; SQS; `STEP_FUNCTIONS_RELIEF_ARN`;
  `STEP_FUNCTIONS_HTTP_CONNECTION_ARN`. **`workflow-runner` is deployed on
  ECS** in `WORKFLOW_TRIGGER_MODE=stepfunctions` as the SQS→Step Functions
  bridge; `INTERNAL_SERVICE_SECRET` is injected from Secrets Manager rather
  than plaintext env.
- **DynamoDB** tables + GSIs (`warmthos-users`, `warmthos-ngos`,
  `warmthos-volunteers`, `warmthos-relief-requests`, `warmthos-inventory`,
  `warmthos-inventory-history`, `warmthos-recommendations`,
  `warmthos-assignments`, `warmthos-audit-logs`, `warmthos-notifications`,
  `warmthos-processed-events`); on-demand; SSE (AWS-managed) + **PITR
  enabled** on all tables; TTL `expiresAt` on `warmthos-processed-events`;
  `force_destroy` on some S3 (not production-safe); KMS customer-managed
  keys remaining.
- **S3** single bucket `warmthos-<env>-storage` with key prefixes
  `relief-attachments/`, `ngo-documents/`, `delivery-proofs/`,
  `audit-reports/`; private; **public access blocked**;
  SSE (AES256); versioning; CORS for the frontend origin; `force_destroy`
  baseline; S3 bucket-policy/KMS hardening remaining.
- **SQS:** `warmthos-ai-analysis-queue` + `warmthos-ai-analysis-dlq`;
  `warmthos-notifications-queue` + `warmthos-notifications-dlq`;
  `warmthos-workflow-events-queue` + `warmthos-workflow-dlq`;
  redrive `maxReceiveCount=3`; visibility timeout. **SNS**
  `warmthos-alerts`. **Step Functions** `warmthos-<env>-relief-workflow`
  (`aws_sfn_state_machine.relief`, ASL `relief-workflow.asl.json`; logging
  `warmthos-<env>-step-functions`; role `step_functions`; policies
  `sqs:SendMessage`, `states:SendTaskSuccess`… per `infra/iam`, actual
  Terraform `aws_iam_role_policy.step_functions`, see IAM notes); **HTTP
  API destinations** + connection `internal`; **EventBridge**
  `warmthos-*-warmthos-pending-request-sla`,
  `warmthos-*-warmthos-expired-assignment-check`,
  `warmthos-*-warmthos-low-inventory-check` scheduled rules + API
  destinations + IAM + `infra/eventbridge/rules.json`. **Cognito** user
  pool + web client; `custom:role`, `ngoIds`, `email`, `role`; admin
  provisioning / groups per user setup; **Amazon Location** place index +
  route calculator. **Secrets Manager** permissions; secrets themselves
  templated but secret creation/injection must be completed (see §4).
- **Monitoring** `infra/monitoring/` module; CloudWatch alarms.

**Routing details:** ALB target `/api/*`; custom Gateway service receives
traffic; Gateway routes downstream. Cognito JWT verification at Gateway;
Cognito `COGNITO_ISSUER` `https://cognito-idp.<region>.amazonaws.com/
<pool-id>`; app client no secret baseline.

## 3. IAM (`infra/iam/` + Terraform)

**Per-service least privilege** policy templates:

| File | Service |
|---|---|
| `gateway.json` | rate limiting Redis (external); forward auth; X-Ray; read Cognito JWKS; no app data writes |
| `auth.json` | DynamoDB `warmthos-users`, `warmthos-ngos`, `warmthos-volunteers`, `warmthos-processed-events`? verify; S3 `warmthos-storage` (`ngo-documents/` prefix) presign; Cognito sync; Secrets |
| `relief-core.json` | DynamoDB relief + inventory + recommendations + assignments + history; S3 attachments + delivery proofs; SQS send; Location `SearchPlaceIndexForText`, `CalculateRoute`; `ConditionExpression`; X-Ray |
| `ai-agent.json` | `bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream` — currently `Resource: "*"`; read-only calls are service-level `x-internal-secret`, not IAM DynamoDB reads; X-Ray; optional `BEDROCK_GUARDRAIL_*`; **no consequential writes** |
| `admin-audit.json` | DynamoDB audit + read relief/auth via service; S3 audit reports + NGO doc read; SQS send; Step Functions `SendTaskSuccess`, `SendTaskFailure`; Secrets; X-Ray |
| `notification.json` | DynamoDB notifications + processed events + user preferences; SQS receive/delete; X-Ray |

**Terraform `aws_iam_role.task`** per service; policies loaded from
`infra/iam/<service>.json` (`templatefile`; `ACCOUNT_ID`, `AWS_REGION`,
`ENVIRONMENT`); `aws_iam_role.task_execution`. Bedrock `Resource` is `*`
in `infra/iam/ai-agent.json` — **scope to model + inference-profile ARNs
before production**; chosen model `anthropic.claude-3-5-sonnet-20240620-v1:0`.
**Step Functions role:** `states:InvokeHTTPEndpoint`,
`events:RetrieveConnectionCredentials`, `events:GetConnection`,
`secretsmanager:GetSecretValue`, `secretsmanager:DescribeSecret`,
`sqs:SendMessage`, CloudWatch log delivery. **EventBridge API destination
role:** `events:InvokeApiDestination`. **X-Ray** per service.
**Production hardening:** no `*` resources, no `iam:*`, no AWS keys in
ECS env; use task roles. AI service only reads backend data through
approved internal HTTP tools, not raw DynamoDB. Run `terraform validate`
+ `terraform plan`. (Some baseline policies use `Resource="*"`; tighten
for production; verify table/bucket names against actual provisioned
names.)

## 4. Secrets (`infra/secrets/` templates; Secrets Manager; env injection)

**Templates (placeholders, safe to commit; never fill + commit):**

- `app-secrets.template.json` — `JWT_SECRET`, `INTERNAL_SERVICE_SECRET`,
  `COGNITO_CLIENT_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`
  (only non-IAM; don't set on ECS Fargate).
- `bedrock.template.json` — `BEDROCK_MODEL_ID`, `BEDROCK_GUARDRAIL_ID`,
  `BEDROCK_GUARDRAIL_VERSION` (AI agent applies guardrail id/version to
  Bedrock calls when set).
- `cognito.template.json` — `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`,
  `COGNITO_CLIENT_SECRET`, `COGNITO_ISSUER`, `VITE_*`, `VITE_AWS_REGION`.

**Mapping:** `SECRETS_MANAGER_PREFIX`, e.g. `warmthos/<env>/app`,
`warmthos/<env>/bedrock`, `warmthos/<env>/cognito`. Terraform creates the
`warmthos/<env>/app` secret + version and injects
`INTERNAL_SERVICE_SECRET` via the ECS task definition `secrets` block
(`valueFrom = <secret arn>:INTERNAL_SERVICE_SECRET::`); non-secret values
(`BEDROCK_MODEL_ID`, guardrail ids, etc.) stay in `environment`. The task
execution role is granted `secretsmanager:GetSecretValue` on that secret.
LocalStack Secrets
Manager for local testing. CI uses GitHub `secrets.*`; frontend `VITE_*`
are public build-time values, not server secrets. `.env.aws.example`;
`.env`; `.gitignore`. **Never commit real keys**; `.env` currently
tracked in repo history with local placeholders — don't add real secrets
and don't create new commits containing `.env`. `INTERNAL_SERVICE_SECRET`
must match gateway/relief/admin/notification/workflow + AI. `JWT_SECRET`
local only. `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` local
LocalStack `test`; AWS tasks use IAM role.

## 5. Monitoring (`infra/monitoring/alarms.tf` + CloudWatch + X-Ray)

- **CloudWatch logs** per service + Step Functions + ALB; structured JSON;
  correlation ids; `LOG_LEVEL`.
- **Alarms** `dlq_messages` per DLQ (`ApproximateNumberOfMessagesVisible`
  > 0); **ALB 5xx spikes**; **Step Functions failures**; **error logs**
  metric filters; alerts → SNS `warmthos-alerts`. Verify X-Ray trace
  propagation (`ENABLE_XRAY`, `x-amzn-trace-id`, `x-correlation-id`).
- **CloudWatch metrics** ALB `HTTPCode_Target_5XX_Count`, `TargetResponseTime`;
  SQS `ApproximateNumberOfMessagesVisible`, `NumberOfMessagesSent`,
  `NumberOfMessagesReceived`, `NumberOfMessagesDeleted`; `workflow-runner`
  ECS task metrics + Step Functions `ExecutionsStarted`/`ExecutionsFailed`;
  DynamoDB `ThrottledRequests`;
  ECS `CPUUtilization`, `MemoryUtilization`; Bedrock `Invocations`,
  `InvocationLatency`, `InvocationClientErrors`, `InvocationServerErrors`,
  `Throttling` (verify account); SNS `NumberOfNotificationsFailed`;
  `warmthos-*` log groups `CLOUDWATCH_LOG_GROUP_PREFIX`.
- **Operations checks:** `GET /health`, `GET /api/health/services`;
  `e2e-test` `CHECK_DLQ=1`; `DLQ empty`; `checkPendingSla`;
  `checkLowInventory`; `checkExpiredAssignments`. **CloudWatch X-Ray
  remaining:** verify propagation; add traces for SQS/Step Functions/SNS
  hop; sample rates; log retention; backup/restore drill.

## 6. CI/CD (`.github/workflows/`)

### `deploy.yml` (AWS Amplify + CloudFront or S3 + CloudFront; ECS Fargate + ALB + ECR)
- Trigger push `main`, `workflow_dispatch`.
- **test** Node 20 + Python 3.11: independent tests `gateway`, `auth`,
  `relief-core`, `admin-audit`, `notification`, `workflow-runner`,
  `ai-agent` (`pip install -r requirements.txt` + `pytest -q`); frontend
  `npm ci && npm run build` `VITE_AUTH_MODE=aws`.
- **terraform:** `hashicorp/setup-terraform@v3` (1.9.5); `terraform init
  -backend=false` + `terraform validate` in `infra/terraform`. Deploy
  `needs: [test, terraform]`. (No `plan`/`apply` in CI yet.)
- **deploy:** AWS credentials; ECR login; build + push per service image
  `warmthos-gateway`, `warmthos-auth`, `warmthos-relief-core`,
  `warmthos-ai-agent`, `warmthos-admin-audit`, `warmthos-notification`,
  `warmthos-workflow-runner` (`:sha`, `:latest`); `aws ecs
  update-service --force-new-deployment` for each; `aws ecs wait
  services-stable`. Frontend `npm run build`; `aws s3 sync --delete`;
  CloudFront invalidation `/*`. Frontend target in comments says Amplify;
  implemented in workflow as S3 + CloudFront; choose Amplify vs S3 +
  CloudFront per product. **Terraform apply** is not run in `deploy.yml`;
  infra applied separately.
- **Required GitHub secrets:** `AWS_REGION`, `AWS_ACCOUNT_ID`,
  `AWS_ACCESS_KEY`, `AWS_SECRET_ACCESS_KEY`, `ECS_CLUSTER`,
  `FRONTEND_S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`. **Vars:**
  `VITE_API_BASE_URL`, `VITE_COGNITO_USER_POOL_ID`,
  `VITE_COGNITO_CLIENT_ID`, `VITE_AWS_REGION`. Secrets must not be
  printed.
- **Remaining CI hardening:** SAST/DAST, container scans, Terraform
  fmt/plan (validate is present), migration checks, canary, OIDC instead of
  long-lived AWS keys, environment approvals, `npm audit`, SBOM, test
  coverage, frontend tests, E2E in CI, Bedrock checks, DLQ checks,
  checkpoint release.

### `deployment_docker.yml` (optional VPS Docker Compose)
- `workflow_dispatch`; rsync source excluding `.git`, `node_modules`,
  `.venv`, `frontend/dist`; require `.env` on server; `docker compose
  build`, `up -d --remove-orphans`; health check `/health`. SSH key
  secrets `DOCKER_*`; `DEPLOY_PATH`; remote `docker compose` uses
  `docker-compose.yml` (not `docker-compose.aws.yml` unless modified).

## 7. Architecture diagrams + docs
- `WarmthOS_AWS_Architecture (2).drawio` (root; source diagram); docs in
  `docs/`; `Readme.md`; `execute.md`. Keep diagrams in sync with
  implemented vs. remaining state. The SQS→Step Functions trigger is now
  wired (via `workflow-runner`), so diagrams should show it. See
  [remaining-work.md](./remaining-work.md).
