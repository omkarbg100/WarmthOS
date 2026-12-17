# WarmthOS — AWS Setup Guide (from zero)

This is the operator runbook for deploying WarmthOS to **real AWS**
(`APP_ENV=aws`, `AI_MODE=bedrock`). It starts from a blank AWS account and
walks through **creating every AWS service** and **configuring it**, then
verifying the deployed app. It is *not* about local/Docker deployment — see
[`local-development.md`](./local-development.md) for that.

Every step states **which AWS service** you touch, **what to configure**, and
**how to verify** it. The repo sources this guide is reconciled against:

- Terraform baseline: [`infra/terraform/`](../infra/terraform/)
- IAM policy templates: [`infra/iam/`](../infra/iam/)
- Secrets templates: [`infra/secrets/`](../infra/secrets/)
- Step Functions ASL: [`infra/step-functions/relief-workflow.asl.json`](../infra/step-functions/relief-workflow.asl.json)
- EventBridge rules: [`infra/eventbridge/rules.json`](../infra/eventbridge/rules.json)
- CI: [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)
- Env template: [`.env.aws.example`](../.env.aws.example)

> **What Terraform already creates vs. what you do by hand**
>
> Terraform creates: VPC + NAT, ALB (+ HTTP listener, target groups, rules),
> ECS cluster, ECR repos, **ECS task definitions + services (7)**, IAM roles,
> DynamoDB tables (SSE + PITR + TTL), S3 buckets (public-access block, SSE,
> versioning, CORS), SQS queues + DLQs, SNS topic, Cognito user pool + client,
> Amazon Location index + route calculator, Step Functions state machine,
> EventBridge connection + scheduled rules, Secrets Manager app secret,
> CloudWatch log groups, and CloudWatch alarms.
>
> You still do by hand: **Bedrock model access**, **building/pushing images**,
> **ElastiCache Redis** (not in Terraform), **HTTPS/ACM**, **frontend hosting**
> (Amplify or S3 + CloudFront), **secret rotation**, and **CI configuration**.

---

## Deployment order at a glance

1. Prerequisites + IAM + CLI (Part 1)
2. Region + Bedrock model access (Part 2)
3. Clone repo + set Terraform variables (Part 3)
4. `terraform apply` — creates networking, data stores, ECS, and everything else (Part 4)
5. Build and push images to ECR (Part 5)
6. Force a new ECS deployment so tasks pick up the images (Part 6)
7. Add ElastiCache Redis + remaining env vars (Part 7)
8. Verify ECS, ALB, Cognito, Step Functions, EventBridge (Parts 8–11)
9. Host the frontend (Part 12)
10. Monitoring, CI/CD, and end-to-end verification (Parts 13–15)

---

## 0. Architecture you are building

```text
Browser ──HTTPS──> CloudFront/Amplify (React) ──JWT──> ALB (HTTPS)
                                                          │ default → Gateway (Node)
            ┌──────────────────────────────────────────────┼────────────────────────────┐
            │ /api/* and /internal/* routed by path                                             │
            ▼            ▼             ▼          ▼             ▼                           │
          Auth        Relief Core     AI Agent   Admin/Audit   Notification                 │
            │            │              │           │             │                         │
            ▼            ▼              ▼           ▼             ▼                         │
         DynamoDB     DynamoDB        Bedrock    DynamoDB       DynamoDB                   │
         S3           S3 / Redis      (Claude)   S3 / SFN       SQS consumer               │
                      SQS ────────────────────────────────────────────────────────────────┘
                        │
           SQS warmthos-ai-analysis-queue
                        │  (ECS workflow-runner bridge, run mode = stepfunctions)
                        ▼
            Step Functions relief-workflow (waitForTaskToken)
                        │
                        ▼
            Human approval via Admin/Audit → SendTaskSuccess
```

| WarmthOS service | Port | AWS services it uses | Key env |
|---|---|---|---|
| **gateway** | 3000 | ALB target, Cognito JWKS, ElastiCache, CloudWatch, X-Ray | `COGNITO_*`, `REDIS_URL`, `CORS_ORIGIN` |
| **auth** | 3001 | DynamoDB, S3 (NGO docs), Cognito | `DDB_*`, `S3_NGO_DOCUMENTS_BUCKET`, `COGNITO_*` |
| **relief-core** | 3002 | DynamoDB, S3, SQS, Location, ElastiCache | `DDB_*`, `SQS_*`, `LOCATION_*`, `REDIS_URL` |
| **ai-agent** | 3003 | Bedrock (Claude 3.5 Sonnet), X-Ray | `BEDROCK_MODEL_ID`, `AI_MODE=bedrock` |
| **admin-audit** | 3004 | DynamoDB, S3, SQS, Step Functions callbacks | `DDB_AUDIT_LOGS_TABLE`, `STEP_FUNCTIONS_RELIEF_ARN` |
| **notification** | 3005 | DynamoDB, SQS receive | `DDB_NOTIFICATIONS_TABLE`, `SQS_NOTIFICATIONS_QUEUE_URL` |
| **workflow-runner** | 3006 | SQS, Step Functions `StartExecution` | `WORKFLOW_TRIGGER_MODE=stepfunctions` |

---

## 1. Prerequisites (account & tools)

### 1.1 AWS account and an admin identity

1. Create/sign in to an AWS account.
2. Enable MFA on the root account and stop using root for day-to-day work.
3. Create an **IAM user** (or IAM Identity Center user) for deployment with
   permissions to create the resources below. For the first run, attach
   `AdministratorAccess`; tighten later (see Part 13). Save its access key.
4. Enable **Billing alerts** (AWS Budgets) — ECS Fargate, NAT Gateway,
   ElastiCache, and Bedrock all cost money.

### 1.2 Install tools

| Tool | Version | Purpose |
|---|---|---|
| AWS CLI v2 | latest | create/inspect resources |
| Terraform | >= 1.6.0 | provision baseline |
| Docker | latest | build images |
| Node.js | >= 22 | local tooling / scripts (images build in Docker) |
| Git | latest | clone repo |
| OpenSSL | latest | generate the internal secret |

### 1.3 Configure the CLI and confirm identity

```bash
aws configure            # region us-east-1, output json
# or: export AWS_PROFILE=warmthos-deploy
aws sts get-caller-identity
```

The `Account` value from the output is your **AWS account id**; you will need
it for ECR image URIs and CI.

---

## 2. Region + Bedrock model access  **[Manual]**

**Service:** Amazon Bedrock.

1. Choose a region where `anthropic.claude-3-5-sonnet-20240620-v1:0` is
   available. This guide uses **`us-east-1`**.
2. Bedrock console → **Model access** → **Manage model access** → request
   **Anthropic Claude 3.5 Sonnet**. Wait until status is **Access granted**.
3. Verify:

```bash
aws bedrock list-foundation-models --region us-east-1 \
  --query "modelSummaries[?modelId=='anthropic.claude-3-5-sonnet-20240620-v1:0'].modelId"
```

> The model id is used in ECS (`BEDROCK_MODEL_ID`) and in
> `infra/terraform/main.tf`. If you pick a different model, change it there and
> re-apply. Bedrock model access is per-region and per-account.

---

## 3. Clone repo + set Terraform variables  **[Terraform]**

```bash
git clone <your-fork-or-repo-url> warmthos
cd warmthos
```

Create `infra/terraform/terraform.tfvars` (git-ignored) with a freshly
generated internal secret. This secret is shared by the services, the
EventBridge connection, and the Step Functions callbacks, so **keep it**:

```bash
cd infra/terraform
SECRET="$(openssl rand -hex 32)"
cat > terraform.tfvars <<EOF
aws_region              = "us-east-1"
project                 = "warmthos"
environment             = "aws"
internal_service_secret = "$SECRET"
EOF
echo "Save this secret for reference: $SECRET"
```

> `infra/terraform/.gitignore` excludes `terraform.tfvars`, `*.tfstate`,
> `.terraform/`, and plan files. Never commit state or tfvars.

---

## 4. Create the AWS infrastructure  **[Terraform]**

Terraform provisions the whole baseline in one apply. Read the resource list
first so you know what is being created and named.

### 4.1 What `terraform apply` creates

| Layer | Resources |
|---|---|
| Network | VPC, public + private subnets, NAT Gateway, route tables (`module "vpc"`) |
| Load balancing | ALB `warmthos-aws-alb`, HTTP :80 listener, one target group + `/health` check per service, listener rules |
| Containers | ECS cluster `warmthos-aws` (Container Insights), **7 task definitions** (`warmthos-aws-<svc>`), **7 ECS services** (`warmthos-<svc>`), ECR repos (`warmthos-<svc>`) |
| IAM | ECS task-execution role, one task role per service, Step Functions role, EventBridge API-destination role |
| Data | 11 DynamoDB tables + GSIs (SSE, PITR, TTL on `warmthos-processed-events`) |
| Storage | 4 S3 buckets (public-access block, SSE, versioning, CORS) |
| Messaging | 3 SQS queues + 3 DLQs (`maxReceiveCount=3`), SNS topic `warmthos-alerts` |
| Orchestration | Step Functions state machine `warmthos-aws-relief-workflow`, EventBridge connection `warmthos-aws-internal`, 3 scheduled rules + API destinations |
| Identity | Cognito user pool `warmthos-aws-users` + web client `warmthos-aws-web` (custom attribute `custom:role`) |
| Maps | Amazon Location place index `warmthos-place-index` + route calculator `warmthos-route-calculator` |
| Secrets | Secrets Manager secret `warmthos-aws/app-secrets` (`INTERNAL_SERVICE_SECRET`) |
| Observability | CloudWatch log groups `/warmthos/aws/<svc>`, alarms + SNS actions |

> The ECS services will start before images exist and report **0 running
> tasks** (image pull failure). That is expected; Part 5 pushes images and
> Part 6 redeploys.

### 4.2 Initialize, plan, apply

```bash
cd infra/terraform
terraform init
terraform validate
terraform plan -out tfplan
terraform apply tfplan
terraform output
```

Save these outputs; they are used throughout:

| Output | Use |
|---|---|
| `alb_dns_name` | API base URL (before your custom domain) |
| `ecr_repositories` | image URIs per service |
| `cognito_user_pool_id`, `cognito_client_id` | gateway/auth + frontend `VITE_*` |
| `sqs_*_queue_url` | E2E script / verification |
| `sns_alerts_topic_arn` | subscribe for alarms |
| `step_functions_relief_arn` | verification + admin-audit |
| `app_secrets_arn` | Secrets Manager reference |

> Optional but recommended for teams: configure a remote Terraform backend
> (S3 + DynamoDB lock) before the first apply so state is shared and durable.
> The baseline currently uses local state.

### 4.3 Naming reference (env must match these)

| Resource | Created name |
|---|---|
| ECR repos | `warmthos-gateway`, `warmthos-auth`, `warmthos-relief-core`, `warmthos-ai-agent`, `warmthos-admin-audit`, `warmthos-notification`, `warmthos-workflow-runner` |
| ECS cluster | `warmthos-aws` |
| ECS services | `warmthos-gateway` … `warmthos-workflow-runner` |
| Task definitions | `warmthos-aws-gateway` … `warmthos-aws-workflow-runner` |
| ALB | `warmthos-aws-alb` (DNS in `alb_dns_name`) |
| Security groups | `warmthos-aws-alb`, `warmthos-aws-ecs` |
| DynamoDB | `warmthos-users`, `warmthos-ngos`, `warmthos-volunteers`, `warmthos-relief-requests`, `warmthos-inventory`, `warmthos-inventory-history`, `warmthos-recommendations`, `warmthos-assignments`, `warmthos-audit-logs`, `warmthos-notifications`, `warmthos-processed-events` |
| S3 | `warmthos-aws-relief-attachments`, `warmthos-aws-ngo-documents`, `warmthos-aws-delivery-proofs`, `warmthos-aws-audit-reports` |
| SQS | `warmthos-ai-analysis-queue`, `warmthos-notifications-queue`, `warmthos-workflow-events-queue` (+ `-dlq`) |
| SNS | `warmthos-alerts` |
| Cognito | pool `warmthos-aws-users`, client `warmthos-aws-web` |
| Secrets | `warmthos-aws/app-secrets` |
| Step Functions | `warmthos-aws-relief-workflow` |
| EventBridge connection | `warmthos-aws-internal` |
| Location | `warmthos-place-index`, `warmthos-route-calculator` |
| Logs | `/warmthos/aws/<svc>`, `/warmthos/aws/step-functions/relief-workflow` |

> ECR repos have **no `aws-` prefix** (`warmthos-gateway`), while most other
> resources are `warmthos-aws-…`. The task definitions reference
> `<repo>:latest`, so push to `warmthos-<svc>`.

---

## 5. Build & push container images to ECR  **[Manual / CI]**

**Service:** Amazon ECR (repos already created).

```bash
ACCT=$(aws sts get-caller-identity --query Account --output text)
REGION=us-east-1
REG="$ACCT.dkr.ecr.$REGION.amazonaws.com"
aws ecr get-login-password --region "$REGION" \
  | docker login --username AWS --password-stdin "$REG"

for svc in gateway auth relief-core ai-agent admin-audit notification workflow-runner; do
  case "$svc" in
    gateway) dir=backend/gateway ;;
    *)       dir=backend/services/$svc ;;
  esac
  docker build -t "$REG/warmthos-$svc:latest" "$dir"
  docker push "$REG/warmthos-$svc:latest"
done
```

All seven services are required, including `workflow-runner` (the SQS→Step
Functions bridge). CI (`.github/workflows/deploy.yml`) does the same with both
`:sha` and `:latest` tags.

---

## 6. Create/refresh the ECS services  **[Terraform + verify]**

**Service:** Amazon ECS on Fargate. Terraform already created the cluster,
task definitions, service roles, log groups, and ALB target groups. This
section is how you **operate and configure** them.

### 6.1 How the services are wired

Each `warmthos-<svc>` service:
- runs 1 task (baseline) on Fargate in the VPC **private** subnets,
- registers with its own ALB target group using `/health`,
- uses the ECS **task role** (no AWS keys in env),
- logs to `/warmthos/aws/<svc>`,
- gets `INTERNAL_SERVICE_SECRET` through the **Secrets Manager `secrets:`
  block** (not plaintext env).

The task definitions inject: `APP_ENV=aws`, `AI_MODE=bedrock`,
`WORKFLOW_TRIGGER_MODE=stepfunctions`, `PORT`, `AWS_REGION`, all
`DDB_*`/`S3_*`/`SQS_*` names, `STEP_FUNCTIONS_RELIEF_ARN`,
`STEP_FUNCTIONS_HTTP_CONNECTION_ARN`, `COGNITO_*`, `LOCATION_*`,
`BEDROCK_MODEL_ID`, and `AUTH_SERVICE_URL`/`RELIEF_SERVICE_URL`/`AI_SERVICE_URL`
(all three point at the ALB DNS).

### 6.2 Force tasks to pick up the images you just pushed

```bash
aws ecs update-service --cluster warmthos-aws --service warmthos-gateway --force-new-deployment
for svc in auth relief-core ai-agent admin-audit notification workflow-runner; do
  aws ecs update-service --cluster warmthos-aws --service "warmthos-$svc" --force-new-deployment
done
```

### 6.3 Verify the services are healthy

```bash
aws ecs list-services --cluster warmthos-aws
aws ecs describe-services --cluster warmthos-aws \
  --services warmthos-gateway warmthos-auth warmthos-relief-core \
             warmthos-ai-agent warmthos-admin-audit warmthos-notification \
             warmthos-workflow-runner \
  --query "services[].{name:serviceName,running:runningCount,desired:desiredCount,status:status}"
```

Wait until running == desired, then check logs:

```bash
aws logs tail /warmthos/aws/gateway --follow
```

Common causes of 0 running tasks: image not pushed to the exact repo, task
role cannot pull the image, missing secret permission, or the container fails
`/health`.

### 6.4 Environment variables Terraform does not inject

Add the ones you need. Edit the `environment` list in the
`aws_ecs_task_definition.svc` resource in `infra/terraform/main.tf`, then
`terraform apply` (creates a new task-definition revision and updates each
service):

| Service | Add |
|---|---|
| gateway | `CORS_ORIGIN`, `REDIS_URL`, `REDIS_KEY_PREFIX`, `RATE_LIMIT_*`, `ENABLE_XRAY=true` |
| auth | `JWT_SECRET`, `JWT_EXPIRES_IN`, `S3_PRESIGN_EXPIRES_SEC` |
| relief-core | `REDIS_URL`, `S3_PRESIGN_EXPIRES_SEC`, `RELIEF_CACHE_TTL_SEC`, `LOW_INVENTORY_THRESHOLD`, `UNCLAIMED_ASSIGNMENT_MINUTES`, `PENDING_REQUEST_SLA_ALERT_WINDOW_MINUTES`, `EXPIRED_ASSIGNMENT_ALERT_WINDOW_MINUTES`, `LOW_INVENTORY_ALERT_WINDOW_MINUTES` |
| admin-audit | `PENDING_REQUEST_SLA_MINUTES`, `S3_PRESIGN_EXPIRES_SEC` |
| ai-agent | `ENABLE_XRAY` |
| notification | `NOTIFICATION_POLL_MS`, `NOTIFICATION_EVENT_ROUTING`, `PROCESSED_EVENT_TTL_SEC` |
| workflow-runner | (all required vars are injected) |

> For production, prefer moving `JWT_SECRET`/Cognito values into the Secrets
> Manager secret and referencing them via `secrets:` too, rather than plain
> env.

### 6.5 Scaling and changes

- **More replicas:** raise `desired_count` in `aws_ecs_service.svc` (or the
  console) after the task role can handle concurrency; the ALB balances across
  them.
- **New image only:** CI does `update-service --force-new-deployment`; no
  Terraform needed.
- **Env/config change:** edit `main.tf`, `terraform apply`, then services roll.
- **Task size:** adjust `cpu`/`memory` in the `local.services` map.

---

## 7. ElastiCache Redis + remaining config  **[Manual]**

**Service:** Amazon ElastiCache (Redis). Not provisioned by Terraform. Used by
**gateway** (rate limiting) and **relief-core** (inventory cache).

Find the VPC, private subnets, and ECS security group:

```bash
VPC_ID=$(aws ec2 describe-vpcs --filters Name=tag:Name,Values=warmthos-aws \
  --query 'Vpcs[0].VpcId' --output text)
aws ec2 describe-subnets --filters Name=vpc-id,Values="$VPC_ID" \
  --query 'Subnets[?MapPublicIpOnLaunch==`false`].SubnetId' --output text
aws ec2 describe-security-groups --filters Name=vpc-id,Values="$VPC_ID" \
  Name=group-name,Values=warmthos-aws-ecs \
  --query 'SecurityGroups[0].GroupId' --output text
```

Create it in the console: **ElastiCache → Redis → Create**.

| Setting | Value |
|---|---|
| Engine | Redis 7.x |
| Cluster mode | Disabled (single node) |
| Node type | `cache.t3.micro` (dev) / larger for prod |
| Subnet group | the warmthos private subnets |
| Security group | allow `6379` **from `warmthos-aws-ecs`** |
| Encryption in transit | enabled (`rediss://`) |
| Encryption at rest | enabled |

Then set `REDIS_URL=rediss://<primary-endpoint>:6379` and
`REDIS_KEY_PREFIX=warmthos:` for **gateway** and **relief-core** (Part 6.4),
and re-apply.

---

## 8. Secrets Manager (verify / rotate)  **[Terraform + manual]**

**Service:** AWS Secrets Manager. Terraform creates
`warmthos-aws/app-secrets` with `INTERNAL_SERVICE_SECRET`, injects it into
every task via `secrets:`, and grants the execution role
`secretsmanager:GetSecretValue`.

```bash
aws secretsmanager describe-secret \
  --secret-id "$(terraform -chdir=infra/terraform output -raw app_secrets_arn)"
```

- The value **must equal** `var.internal_service_secret` (and therefore the
  EventBridge connection header and the ASL `internalSecret`). Terraform keeps
  them in sync from the same variable.
- **Rotation (production):** rotate the secret and re-apply with the same new
  `internal_service_secret` so all three stay aligned; then force ECS
  redeploys. Do not rotate one side only.
- Do **not** commit `.env` or `terraform.tfvars`; if a real key was ever
  committed, rotate and scrub history.

---

## 9. Cognito + first admin  **[Manual]**

**Service:** Amazon Cognito (pool `warmthos-aws-users`, client
`warmthos-aws-web` created by Terraform; custom attribute `custom:role`).

| Setting | Value |
|---|---|
| Sign-in | Email |
| Custom attribute | `custom:role` (String, mutable) |
| App client | no secret; `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`, `ALLOW_REFRESH_TOKEN_AUTH` |
| Email verification | enabled (`CONFIRM_WITH_CODE`) |

Create the first admin and set the role claim:

```bash
POOL=$(terraform -chdir=infra/terraform output -raw cognito_user_pool_id)
aws cognito-idp admin-create-user --user-pool-id "$POOL" \
  --username admin@example.com \
  --user-attributes Name=email,Value=admin@example.com \
    Name=email_verified,Value=true Name=custom:role,Value=ADMIN
aws cognito-idp admin-set-user-password --user-pool-id "$POOL" \
  --username admin@example.com --password '<StrongPass123>' --permanent
```

The gateway reads `custom:role` (falling back to `role`/groups).
`COGNITO_ISSUER=https://cognito-idp.<region>.amazonaws.com/<pool>`. Normal
users register through the app.

> If `terraform apply` rejects the Cognito schema, the custom attribute name
> must be prefixed `custom:role` (the repo's `main.tf` uses `custom:role`).

---

## 10. ALB, HTTPS, and routing  **[Manual hardening]**

**Service:** Elastic Load Balancing + ACM.

The baseline has an **HTTP :80** listener only, with path rules that route
`/api/auth`, `/api/relief`, `/api/ai`, `/api/admin`, `/api/notifications`, and
`/internal/*` **directly** to downstream target groups (the default action
forwards to gateway).

For production:

1. Request an **ACM certificate** for `api.<your-domain>` (DNS validation).
2. Add a **:443 HTTPS listener** with that cert; change :80 to redirect to
   :443.
3. Routing security:
   - Prefer forwarding **all `/api/*` to the gateway** so JWT verification,
     header stripping, and rate limiting always run.
   - Keep **`/internal/*` off the public listener** (internal listener or
     SG-restricted) so only EventBridge/Step Functions/VPC can reach it.
4. Set `CORS_ORIGIN` to the frontend origin and
   `VITE_API_BASE_URL=https://api.<your-domain>/api`.

Verify:

```bash
curl -s "https://api.<your-domain>/health"
curl -s "https://api.<your-domain>/api/health/services"
```

---

## 11. Step Functions + workflow-runner trigger  **[Terraform + verify]**

**Services:** Step Functions, SQS, ECS `workflow-runner`.

- `workflow-runner` runs with `WORKFLOW_TRIGGER_MODE=stepfunctions`: it reads
  `warmthos-ai-analysis-queue` and calls `StartExecution` on
  `warmthos-aws-relief-workflow` once per message, passing the ASL input
  (`requestId`, `reliefBaseUrl`, `aiBaseUrl`, `workflowEventsQueueUrl`,
  `notificationsQueueUrl`, `internalSecret`, `connectionArn`).
- The state machine flow is `ValidateRequest → AIAnalysis → CheckInventory →
  HumanApproval (waitForTaskToken) → AssignResources`, with `Retry` and
  `Catch → NotifyFailure`. `HumanApproval` has timeout/heartbeat.
- Exact-once approval: Admin `approve` with a `taskToken` only sends
  `SendTaskSuccess`; `AssignResources` performs the single
  reserve + assign + approval notification. The task token is recorded
  server-side by the admin-audit workflow-events consumer.

Verify:

```bash
Q=$(terraform -chdir=infra/terraform output -raw sqs_ai_analysis_queue_url)
aws sqs get-queue-attributes --queue-url "$Q" --attribute-names ApproximateNumberOfMessages
aws stepfunctions list-executions \
  --state-machine-arn "$(terraform -chdir=infra/terraform output -raw step_functions_relief_arn)" \
  --max-items 5
```

You can also start a manual execution with real values:

```bash
aws stepfunctions start-execution \
  --state-machine-arn "<step_functions_relief_arn>" \
  --input '{"requestId":"<real-request-id>","reliefBaseUrl":"http://<alb_dns>","aiBaseUrl":"http://<alb_dns>","workflowEventsQueueUrl":"<url>","notificationsQueueUrl":"<url>","internalSecret":"<secret>","connectionArn":"<connection-arn>"'
aws stepfunctions describe-execution --execution-arn <arn>
```

---

## 12. EventBridge scheduled checks  **[Terraform + verify]**

Terraform creates three EventBridge rules that POST to internal endpoints via
the `warmthos-aws-internal` connection (`x-internal-secret`):

| Rule | Rate | Target |
|---|---|---|
| `warmthos-aws-pending-request-sla` | `rate(15 minutes)` | admin-audit `/internal/admin/checks/pending-sla` |
| `warmthos-aws-expired-assignment-check` | `rate(30 minutes)` | relief-core `/internal/relief/checks/expired-assignments` |
| `warmthos-aws-low-inventory-check` | `rate(6 hours)` | relief-core `/internal/relief/checks/low-inventory` |

Verify rules are enabled and destinations return 2xx (CloudWatch metrics /
logs for API destinations). Scheduled-check notifications use windowed
`eventId`s so repeats within a window are deduped and later windows re-alert.

---

## 13. Frontend hosting (Amplify or S3 + CloudFront)  **[Manual]**

Terraform does not create the frontend. Choose one (CI implements S3 +
CloudFront).

**Build-time public env:** `VITE_API_BASE_URL`, `VITE_AWS_REGION`,
`VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`, `VITE_AUTH_MODE=aws`.

### Option A — Amplify Hosting
1. Amplify → New app → Host web app → connect GitHub, branch `main`.
2. Build: `cd frontend && npm ci && npm run build`; artifact `frontend/dist`.
3. Set the `VITE_*` env vars.
4. Amplify gives CloudFront + HTTPS + domain. Add that domain to S3 CORS and
   `CORS_ORIGIN`.

### Option B — S3 + CloudFront
```bash
aws s3 mb s3://warmthos-frontend
cd frontend && npm ci && npm run build && cd ..
aws s3 sync frontend/dist s3://warmthos-frontend --delete
# CloudFront: origin = S3 (OAC), default root = index.html,
# 403/404 -> /index.html (SPA), ACM cert, HTTP->HTTPS
aws cloudfront create-invalidation --distribution-id <DIST_ID> --paths '/*'
```

Then tighten S3 CORS origins to the frontend domain:

```bash
aws s3api put-bucket-cors --bucket warmthos-aws-relief-attachments \
  --cors-configuration file://cors.json
```

(Repeat for NGO-documents, delivery-proofs, audit-reports; also update the
`aws_s3_bucket_cors_configuration.this` resource in `main.tf` so re-applies
keep it.)

---

## 14. Monitoring, alarms, and logs  **[Terraform + verify]**

- Logs: `/warmthos/aws/<svc>` and `/warmthos/aws/step-functions/relief-workflow`.
  Verify JSON structured logs + correlation ids.
- Alarms (`infra/monitoring/`): DLQ depth > 0, ALB 5xx, Step Functions
  failures, error-log metric filters. Subscribe to the SNS topic:
  ```bash
  aws sns subscribe --topic-arn "$(terraform -chdir=infra/terraform output -raw sns_alerts_topic_arn)" \
    --protocol email --notification-endpoint you@example.com
  ```
- X-Ray: set `ENABLE_XRAY=true` on services and confirm traces propagate
  gateway → services → Bedrock.

---

## 15. CI/CD (GitHub Actions)  **[Manual]**

Workflow: [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)
(test → terraform validate → build/push all 7 images → ECS force redeploy →
frontend sync + CloudFront invalidate).

Repository **secrets**: `AWS_REGION`, `AWS_ACCOUNT_ID`, `AWS_ACCESS_KEY`,
`AWS_SECRET_ACCESS_KEY`, `ECS_CLUSTER` (`warmthos-aws`),
`FRONTEND_S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`.

Repository **vars**: `VITE_API_BASE_URL`, `VITE_COGNITO_USER_POOL_ID`,
`VITE_COGNITO_CLIENT_ID`, `VITE_AWS_REGION`.

CI does **not** run `terraform apply` (infra is applied manually, Part 4). It
runs `terraform init -backend=false` + `terraform validate` as a guard. Prefer
moving `AWS_ACCESS_KEY` to **GitHub OIDC** role assumption.

---

## 16. End-to-end verification

1. **ECS stable:**
   ```bash
   aws ecs wait services-stable --cluster warmthos-aws \
     --services warmthos-gateway warmthos-auth warmthos-relief-core \
                warmthos-ai-agent warmthos-admin-audit warmthos-notification \
                warmthos-workflow-runner
   ```
2. **Health:** `curl https://<api-domain>/health` and
   `curl https://<api-domain>/api/health/services`.
3. **Workflow:** submit a relief request; confirm a message hits
   `warmthos-ai-analysis-queue`, a Step Functions execution starts, AI returns
   a Bedrock recommendation (`PENDING_APPROVAL`), admin approves → inventory
   reserved, assignment created, notification delivered, execution
   `Succeeded`.
4. **E2E script (AWS mode):**
   ```bash
   BASE_URL=https://<api-domain> CHECK_DLQ=1 \
   SQS_AI_ANALYSIS_QUEUE_URL=<url> SQS_AI_ANALYSIS_DLQ_URL=<dlq> \
   SQS_NOTIFICATIONS_QUEUE_URL=<url> SQS_NOTIFICATIONS_DLQ_URL=<dlq> \
   SQS_WORKFLOW_EVENTS_QUEUE_URL=<url> SQS_WORKFLOW_EVENTS_DLQ_URL=<dlq> \
   AWS_REGION=us-east-1 node infra/scripts/e2e-test.mjs
   ```
5. **DLQs empty** (expect `0` for each):
   ```bash
   for q in warmthos-ai-analysis-dlq warmthos-notifications-dlq warmthos-workflow-events-dlq; do
     URL=$(aws sqs get-queue-url --queue-name "$q" --query QueueUrl --output text)
     echo -n "$q: "
     aws sqs get-queue-attributes --queue-url "$URL" \
       --attribute-names ApproximateNumberOfMessages --query 'Attributes.ApproximateNumberOfMessages' --output text
   done
   ```

---

## 17. Go-live checklist

Pull the authoritative list from [`remaining-work.md`](./remaining-work.md).
Before production:

- [ ] Images pushed for all 7 services; ECS services running == desired.
- [ ] Bedrock access granted and `AI_MODE=bedrock` returns valid recommendations.
- [ ] HTTPS on ALB; `/internal/*` not publicly reachable; public `/api/*`
      goes through the gateway.
- [ ] First admin created and can log in; role claim is `ADMIN`.
- [ ] ElastiCache reachable from ECS (`REDIS_URL` set for gateway/relief-core).
- [ ] S3 CORS restricted to the frontend origin; bucket names are
      `warmthos-aws-*`.
- [ ] Step Functions execution starts from a new request and pauses at
      `HumanApproval`; approve resumes it to `Succeeded`.
- [ ] EventBridge scheduled checks fire and return 2xx.
- [ ] CloudWatch alarms wired to SNS and subscription confirmed; X-Ray traces.
- [ ] Secret rotation plan; no real secrets in git; `.env`/`tfvars`/state not committed.
- [ ] Frontend hosted with HTTPS and `VITE_*` aligned with Cognito/API.

---

## Appendix A — Environment variable → AWS service

| Env var(s) | AWS service | Set on |
|---|---|---|
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_ISSUER` | Cognito | gateway, auth (Terraform) |
| `VITE_COGNITO_*`, `VITE_AWS_REGION`, `VITE_API_BASE_URL`, `VITE_AUTH_MODE` | Cognito / build | frontend build (CI) |
| `DDB_*_TABLE` | DynamoDB | auth, relief-core, admin-audit, notification (Terraform) |
| `S3_*_BUCKET`, `S3_PRESIGN_EXPIRES_SEC` | S3 | auth, relief-core, admin-audit |
| `SQS_*_QUEUE_URL` | SQS | relief-core, admin-audit, notification, workflow-runner (Terraform) |
| `STEP_FUNCTIONS_RELIEF_ARN`, `STEP_FUNCTIONS_HTTP_CONNECTION_ARN` | Step Functions | admin-audit, workflow-runner (Terraform) |
| `LOCATION_PLACE_INDEX`, `LOCATION_ROUTE_CALCULATOR` | Amazon Location | relief-core (Terraform) |
| `REDIS_URL`, `REDIS_KEY_PREFIX` | ElastiCache | gateway, relief-core (manual) |
| `BEDROCK_MODEL_ID`, `AI_MODE` | Bedrock | ai-agent (Terraform) |
| `INTERNAL_SERVICE_SECRET` | Secrets Manager | all services (Terraform `secrets:`) |
| `JWT_SECRET` | Secrets Manager | gateway/auth (manual/secret) |
| `ENABLE_XRAY`, `CLOUDWATCH_LOG_GROUP_PREFIX` | X-Ray / CloudWatch | all |
| `CORS_ORIGIN` | gateway | gateway (manual) |

## Appendix B — DynamoDB tables + GSIs

| Table | PK / SK | GSIs |
|---|---|---|
| `warmthos-users` | `userId` | `email-index` (email) |
| `warmthos-ngos` | `ngoId` | `region-status-index` (region, verificationStatus) |
| `warmthos-volunteers` | `volunteerId` | `region-availability-index` (region, availability) |
| `warmthos-relief-requests` | `requestId` | `citizenId-createdAt-index`, `region-status-index`, `status-priority-index` |
| `warmthos-inventory` | `ngoId` / `category` | — |
| `warmthos-inventory-history` | `ngoId` / `historyId` | — |
| `warmthos-recommendations` | `requestId` / `ngoId` | `ngoId-status-index` |
| `warmthos-assignments` | `assignmentId` | `volunteerId-status-index`, `status-createdAt-index` |
| `warmthos-audit-logs` | `auditId` | `actorId-createdAt-index`, `entityId-createdAt-index` |
| `warmthos-notifications` | `recipientId` / `notificationId` | — |
| `warmthos-processed-events` | `eventId` | — (TTL `expiresAt`) |

## Appendix C — Queues, buckets, topics

| Kind | Name |
|---|---|
| SQS | `warmthos-ai-analysis-queue` (+ `warmthos-ai-analysis-dlq`) |
| SQS | `warmthos-notifications-queue` (+ `warmthos-notifications-dlq`) |
| SQS | `warmthos-workflow-events-queue` (+ `warmthos-workflow-events-dlq`) |
| SNS | `warmthos-alerts` |
| S3 | `warmthos-aws-relief-attachments`, `warmthos-aws-ngo-documents`, `warmthos-aws-delivery-proofs`, `warmthos-aws-audit-reports` |

Queues use `maxReceiveCount=3` and a 30s visibility timeout.
