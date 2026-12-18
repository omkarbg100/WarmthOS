# WarmthOS — AWS Setup (Console Runbook)

A clear, step-by-step guide to deploy WarmthOS to real AWS using the **AWS
Management Console**. Same architecture as the project: 7 containerised
services on **ECS Fargate**, fronted by an **Application Load Balancer**,
with **DynamoDB**, one **S3 bucket**, **SQS**, **Step Functions**,
**EventBridge**, **Cognito**, **Secrets Manager**, **Amazon Location**, and
**CloudFront**.

You only need **Docker** on your computer to build the images. Everything else
is done in the browser.

> Automated alternative: everything here also exists as Terraform in
> [`infra/terraform/`](../infra/terraform/). This guide is the manual path.

---

## What you will build

```text
Browser ──HTTPS──> CloudFront (React) ──JWT──> ALB :80/:443
                                                 │
                            default /api/*, /health ──> gateway
                    /api/ai/analyze-request* ────────> ai-agent
                    /internal/relief* ───────────────> relief-core
                    /internal/admin* ────────────────> admin-audit
                                                 │
        gateway ── Service Connect (internal DNS) ──> auth | relief-core |
                                                     ai-agent | admin-audit |
                                                     notification
                                                 │
        relief-core ──> SQS(ai-analysis) ──> workflow-runner ──> Step Functions
                                                 │
        Step Functions ──> Bedrock (Claude) + human approval ──> relief-core
                                                 │
        EventBridge (scheduled) ──> /internal/* checks ──> relief-core/admin
```

| Service | Port | Uses |
|---|---|---|
| gateway | 3000 | ALB entry, Cognito JWT, proxies to services |
| auth | 3001 | DynamoDB, S3, Cognito |
| relief-core | 3002 | DynamoDB, S3, SQS, Location |
| ai-agent | 3003 | Bedrock (Claude 3.5 Sonnet) |
| admin-audit | 3004 | DynamoDB, S3, SQS, Step Functions callbacks |
| notification | 3005 | DynamoDB, SQS |
| workflow-runner | 3006 | SQS → Step Functions |

---

## Before you start

- [ ] **Region** — pick one (this guide uses `us-east-1`) and use it for everything.
- [ ] **Bedrock access** — open **Amazon Bedrock → Model access → Manage model
  access** and enable **Anthropic Claude 3.5 Sonnet**
  (`anthropic.claude-3-5-sonnet-20240620-v1:0`). Wait for **Access granted**.
  *This cannot be automated; do it first.*
- [ ] **Docker Desktop** installed (to build/push 7 images).
- [ ] **Budget** — Fargate, ALB, NAT, ElastiCache, and Bedrock all cost money.
  Create a small budget alert.
- [ ] **IAM user** with **AdministratorAccess** for the first build.

### Values sheet — fill as you go

| Value | From | Your value |
|---|---|---|
| AWS account ID | account menu (top right) | |
| Region | your choice | `us-east-1` |
| VPC ID | Part 2 | |
| Public subnet IDs (2) | Part 2 | |
| Private subnet IDs (2) | Part 2 | |
| ALB security group ID | Part 2 | |
| ECS security group ID | Part 2 | |
| S3 bucket name | Part 4 | `warmthos-aws-storage` |
| Internal secret | Part 5 | |
| Secrets Manager ARN | Part 5 | |
| Cognito user pool ID | Part 6 | |
| Cognito app client ID | Part 6 | |
| AI-analysis queue URL | Part 4 | |
| Notifications queue URL | Part 4 | |
| Workflow-events queue URL | Part 4 | |
| ALB DNS name | Part 10 | |
| Step Functions ARN | Part 11 | |
| EventBridge connection ARN | Part 12 | |
| Redis primary endpoint | Part 16 | |

### Deploy order (checklist)

- [ ] 1. Network (VPC + subnets + security groups)
- [ ] 2. DynamoDB tables
- [ ] 3. SQS queues + DLQs
- [ ] 4. S3 bucket
- [ ] 5. Secrets Manager
- [ ] 6. Cognito
- [ ] 7. Amazon Location
- [ ] 8. ECR + build/push images
- [ ] 9. IAM roles
- [ ] 10. ALB + target groups
- [ ] 11. Step Functions
- [ ] 12. EventBridge
- [ ] 13. ECS cluster + log groups
- [ ] 14. ECS task definitions
- [ ] 15. ECS services
- [ ] 16. ElastiCache Redis
- [ ] 17. Frontend hosting
- [ ] 18. HTTPS
- [ ] 19. Monitoring
- [ ] 20. Verify

---

## Part 1 — Network

**Service:** VPC / EC2.

1. **VPC → Create VPC → VPC and more**:
   - Name tag: `warmthos`
   - IPv4 CIDR: `10.0.0.0/16`
   - AZs: **2**; Public subnets: **2**; Private subnets: **2**
   - NAT gateways: **1 per AZ**
   - VPC endpoints: none
2. Create, then copy into your sheet: **VPC ID**, the **2 public subnet IDs**,
   the **2 private subnet IDs**.
3. **EC2 → Security groups → Create security group** twice:
   - `warmthos-aws-alb` — VPC `warmthos`; inbound `HTTP 80` and `HTTPS 443`
     from `0.0.0.0/0`; outbound default.
   - `warmthos-aws-ecs` — VPC `warmthos`; inbound **All TCP** from the
     `warmthos-aws-alb` security group, and **All TCP** from itself (Redis);
     outbound default.
4. Copy both security group IDs.

---

## Part 2 — DynamoDB

**Service:** DynamoDB → Create table. For every table: **On-demand** capacity,
encryption default, PITR **on**, GSIs projection **All**.

| Table | Partition key | Sort key | GSIs (name: PK → SK) |
|---|---|---|---|
| `warmthos-users` | `userId` | — | `email-index`: `email` |
| `warmthos-ngos` | `ngoId` | — | `region-status-index`: `region` → `verificationStatus` |
| `warmthos-volunteers` | `volunteerId` | — | `region-availability-index`: `region` → `availability` |
| `warmthos-relief-requests` | `requestId` | — | `citizenId-createdAt-index`: `citizenId`→`createdAt`; `region-status-index`: `region`→`status`; `status-priority-index`: `status`→`priorityScore` (**Number**) |
| `warmthos-inventory` | `ngoId` | `category` | — |
| `warmthos-inventory-history` | `ngoId` | `historyId` | — |
| `warmthos-recommendations` | `requestId` | `ngoId` | `ngoId-status-index`: `ngoId`→`status` |
| `warmthos-assignments` | `assignmentId` | — | `volunteerId-status-index`: `volunteerId`→`status`; `status-createdAt-index`: `status`→`createdAt` |
| `warmthos-audit-logs` | `auditId` | — | `actorId-createdAt-index`: `actorId`→`createdAt`; `entityId-createdAt-index`: `entityId`→`createdAt` |
| `warmthos-notifications` | `recipientId` | `notificationId` | — |
| `warmthos-processed-events` | `eventId` | — | — (enable TTL `expiresAt`) |

---

## Part 3 — SQS queues + DLQs

**Service:** SQS. Create **Standard** queues.

1. Create the DLQs first (default settings):
   `warmthos-ai-analysis-dlq`, `warmthos-notifications-dlq`,
   `warmthos-workflow-events-dlq`.
2. Create the main queues. For each: **Visibility timeout 30s**, **Redrive
   policy** → matching DLQ, **maxReceiveCount = 3**.

| Main queue | DLQ |
|---|---|
| `warmthos-ai-analysis-queue` | `warmthos-ai-analysis-dlq` |
| `warmthos-notifications-queue` | `warmthos-notifications-dlq` |
| `warmthos-workflow-events-queue` | `warmthos-workflow-events-dlq` |

3. Copy the three **main queue URLs**.

---

## Part 4 — S3 (one bucket)

**Service:** S3 → Create bucket.

- Name: `warmthos-aws-storage`
- Region: your region
- **Block all public access**: ON
- **Versioning**: Enable
- **Encryption**: SSE-S3 (default)

Add a **CORS** rule (bucket → Permissions → CORS):

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET", "PUT", "POST", "HEAD"],
    "AllowedOrigins": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

> One bucket, four prefixes. The app isolates objects by key prefix:
> `relief-attachments/`, `ngo-documents/`, `delivery-proofs/`,
> `audit-reports/`. No extra buckets needed.

---

## Part 5 — Secrets Manager

**Service:** Secrets Manager → Store a new secret.

1. Secret type: **Credentials for other database** (exposes **Generate**).
2. Username: `warmthos`; **Password**: click **Generate**.
3. Name: `warmthos-aws/app-secrets`; leave rotation off; **Store**.
4. **Retrieve secret value** → copy the `password` into your sheet as the
   **Internal secret**.
5. Copy the secret **ARN**.

---

## Part 6 — Cognito

**Service:** Cognito → User pools → Create user pool.

1. Sign-in: **Email**. MFA: **No MFA**.
2. Custom attribute: `role` (String, mutable, not required) → stored as `custom:role`.
3. Name: `warmthos-aws-users`.
4. App client `warmthos-aws-web`:
   - No client secret (public SPA)
   - Auth flows: `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`,
     `ALLOW_REFRESH_TOKEN_AUTH`
   - Callback/sign-out: `http://localhost:5173` (add your domain later)
5. Copy **User pool ID** and **App client ID**.
6. **Users → Create user**: `admin@example.com`, verified, permanent password →
   set attribute `custom:role = ADMIN`.

Issuer: `https://cognito-idp.<REGION>.amazonaws.com/<USER_POOL_ID>`

---

## Part 7 — Amazon Location

**Service:** Amazon Location Service.

1. **Place indexes → Create**: `warmthos-place-index` (provider e.g. Esri).
2. **Route calculators → Create**: `warmthos-route-calculator` (same provider).

---

## Part 8 — ECR + build/push images

**Service:** ECR (private repos), plus your local Docker.

1. Create 7 repos: `warmthos-gateway`, `warmthos-auth`, `warmthos-relief-core`,
   `warmthos-ai-agent`, `warmthos-admin-audit`, `warmthos-notification`,
   `warmthos-workflow-runner`.
2. From the repo root, build and push:

```bash
ACCT=<ACCOUNT_ID>; REGION=us-east-1
REG="$ACCT.dkr.ecr.$REGION.amazonaws.com"
aws ecr get-login-password --region "$REGION" \
  | docker login --username AWS --password-stdin "$REG"

for svc in gateway auth relief-core ai-agent admin-audit notification workflow-runner; do
  if [ "$svc" = "gateway" ]; then dir=backend/gateway; else dir=backend/services/$svc; fi
  docker build -t "$REG/warmthos-$svc:latest" "$dir"
  docker push "$REG/warmthos-$svc:latest"
done
```

---

## Part 9 — IAM roles

**Service:** IAM. Create before the task definitions.

1. **ECS task execution role** `warmthos-aws-ecs-exec`:
   - Trust: Elastic Container Service Task
   - Attach `AmazonECSTaskExecutionRolePolicy`
   - Inline policy `warmthos-aws-ecs-exec-secrets` → `secretsmanager:GetSecretValue`
     on your secret ARN.
2. **Per-service task roles** — create one per service
   (`warmthos-aws-<svc>-task`, trust: ECS Task). For each, paste the matching
   file from `infra/iam/` after replacing placeholders:
   - `${ACCOUNT_ID}` → account id
   - `${AWS_REGION}` → region
   - `${ENVIRONMENT}` → `aws`

   Files: `gateway.json`, `auth.json`, `relief-core.json`, `ai-agent.json`,
   `admin-audit.json`, `notification.json`, `workflow-runner.json`.
   Name each inline policy `warmthos-aws-<svc>-task-policy`.
3. **Step Functions role** `warmthos-aws-step-functions` (trust: Step Functions):
   `sqs:SendMessage` (notifications + workflow-events queues),
   `states:InvokeHTTPEndpoint` (`*`), `events:RetrieveConnectionCredentials`,
   `events:GetConnection` (connection ARN), `secretsmanager:GetSecretValue`
   (`secret:events!connection/*`), and CloudWatch log-delivery actions.
4. **EventBridge role** `warmthos-aws-eventbridge-api-destination` (trust:
   `events.amazonaws.com`): `events:InvokeApiDestination` on your destinations
   (use `*` now, tighten later).

---

## Part 10 — ALB + target groups

**Service:** EC2 → Target groups / Load balancers.

### 10.1 Target groups (IP type, HTTP, path `/health`, codes `200-399`)

| Name | Port |
|---|---|
| `warmthos-aws-gateway` | 3000 |
| `warmthos-aws-relief-core` | 3002 |
| `warmthos-aws-ai-agent` | 3003 |
| `warmthos-aws-admin-audit` | 3004 |

### 10.2 Load balancer

- Name `warmthos-aws-alb`, **Internet-facing**, VPC `warmthos`,
  **2 public subnets**, SG `warmthos-aws-alb`.
- Listener **HTTP :80** → default **Forward** to `warmthos-aws-gateway`.
- Copy the **DNS name**.

### 10.3 Listener rules (add before default)

| Path | Forward to |
|---|---|
| `/api/ai/analyze-request*` | `warmthos-aws-ai-agent` |
| `/internal/relief*` | `warmthos-aws-relief-core` |
| `/internal/admin*` | `warmthos-aws-admin-audit` |

Everything else (`/api/*`, `/health`) hits the gateway (default). Services do
**not** verify JWTs — always keep the gateway in the path for `/api/*`.

---

## Part 11 — Step Functions

**Service:** Step Functions → Create state machine → **Blank / Standard**.

- Name: `warmthos-aws-relief-workflow`
- Role: `warmthos-aws-step-functions`
- Definition: paste the entire contents of
  [`infra/step-functions/relief-workflow.asl.json`](../infra/step-functions/relief-workflow.asl.json)
- Create, then copy the **state machine ARN**.

Optional: edit → **Logging** → log group
`/warmthos/aws/step-functions/relief-workflow`, level **ALL**.

---

## Part 12 — EventBridge

**Service:** EventBridge.

### 12.1 Connection (holds the internal secret)

- Name `warmthos-aws-internal`; type **API key**;
  key name `x-internal-secret`; value = the Secrets Manager **password**.
- Copy the **connection ARN**.

### 12.2 API destinations (`http://<ALB_DNS>/...`)

| Name | Method | Endpoint |
|---|---|---|
| `warmthos-aws-pending-request-sla` | POST | `/internal/admin/checks/pending-sla` |
| `warmthos-aws-expired-assignment-check` | POST | `/internal/relief/checks/expired-assignments` |
| `warmthos-aws-low-inventory-check` | POST | `/internal/relief/checks/low-inventory` |

Connection = `warmthos-aws-internal`, rate limit 5. Then tighten the
EventBridge role policy to these destination ARNs.

### 12.3 Scheduled rules (event bus `default`)

| Rule | Schedule | Target | Input |
|---|---|---|---|
| `warmthos-aws-pending-request-sla` | `rate(15 minutes)` | pending-request-sla destination | `{"check":"pending-request-sla","service":"admin-audit","path":"/internal/admin/checks/pending-sla"}` |
| `warmthos-aws-expired-assignment-check` | `rate(30 minutes)` | expired-assignment destination | `{"check":"expired-assignment-check","service":"relief-core","path":"/internal/relief/checks/expired-assignments"}` |
| `warmthos-aws-low-inventory-check` | `rate(6 hours)` | low-inventory destination | `{"check":"low-inventory-check","service":"relief-core","path":"/internal/relief/checks/low-inventory"}` |

Execution role for each target: `warmthos-aws-eventbridge-api-destination`.

---

## Part 13 — ECS cluster + log groups

**Service:** ECS + CloudWatch.

1. **ECS → Clusters → Create**: name `warmthos-aws`, **AWS Fargate**, turn on
   **Container Insights**.
2. **CloudWatch → Log groups → Create** `/warmthos/aws/<svc>` for:
   `gateway`, `auth`, `relief-core`, `ai-agent`, `admin-audit`, `notification`,
   `workflow-runner`, and `/warmthos/aws/step-functions/relief-workflow`.

---

## Part 14 — ECS task definitions

**Service:** ECS → Task definitions → Create → **JSON**.

Create one per service. Sizes:

| Service | Port | CPU | Memory |
|---|---|---|---|
| gateway | 3000 | 256 | 512 |
| auth | 3001 | 256 | 512 |
| relief-core | 3002 | 256 | 512 |
| ai-agent | 3003 | 512 | 1024 |
| admin-audit | 3004 | 256 | 512 |
| notification | 3005 | 256 | 512 |
| workflow-runner | 3006 | 256 | 512 |

### Template (replace `<...>` placeholders)

```json
{
  "family": "warmthos-aws-<SERVICE>",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "<CPU>",
  "memory": "<MEMORY>",
  "executionRoleArn": "arn:aws:iam::<ACCOUNT_ID>:role/warmthos-aws-ecs-exec",
  "taskRoleArn": "arn:aws:iam::<ACCOUNT_ID>:role/warmthos-aws-<SERVICE>-task",
  "containerDefinitions": [
    {
      "name": "<SERVICE>",
      "image": "<ACCOUNT_ID>.dkr.ecr.<REGION>.amazonaws.com/warmthos-<SERVICE>:latest",
      "essential": true,
      "portMappings": [{ "containerPort": <PORT>, "hostPort": <PORT>, "protocol": "tcp" }],
      "environment": [
        { "name": "APP_ENV", "value": "aws" },
        { "name": "AI_MODE", "value": "bedrock" },
        { "name": "WORKFLOW_TRIGGER_MODE", "value": "stepfunctions" },
        { "name": "PORT", "value": "<PORT>" },
        { "name": "AWS_REGION", "value": "<REGION>" },
        { "name": "AUTH_SERVICE_URL", "value": "<AUTH_SERVICE_URL>" },
        { "name": "RELIEF_SERVICE_URL", "value": "<RELIEF_SERVICE_URL>" },
        { "name": "AI_SERVICE_URL", "value": "<AI_SERVICE_URL>" },
        { "name": "ADMIN_SERVICE_URL", "value": "<ADMIN_SERVICE_URL>" },
        { "name": "NOTIFICATION_SERVICE_URL", "value": "<NOTIFICATION_SERVICE_URL>" },
        { "name": "DDB_USERS_TABLE", "value": "warmthos-users" },
        { "name": "DDB_NGOS_TABLE", "value": "warmthos-ngos" },
        { "name": "DDB_VOLUNTEERS_TABLE", "value": "warmthos-volunteers" },
        { "name": "DDB_REQUESTS_TABLE", "value": "warmthos-relief-requests" },
        { "name": "DDB_INVENTORY_TABLE", "value": "warmthos-inventory" },
        { "name": "DDB_INVENTORY_HISTORY_TABLE", "value": "warmthos-inventory-history" },
        { "name": "DDB_RECOMMENDATIONS_TABLE", "value": "warmthos-recommendations" },
        { "name": "DDB_ASSIGNMENTS_TABLE", "value": "warmthos-assignments" },
        { "name": "DDB_AUDIT_LOGS_TABLE", "value": "warmthos-audit-logs" },
        { "name": "DDB_NOTIFICATIONS_TABLE", "value": "warmthos-notifications" },
        { "name": "DDB_PROCESSED_EVENTS_TABLE", "value": "warmthos-processed-events" },
        { "name": "S3_BUCKET", "value": "warmthos-aws-storage" },
        { "name": "SQS_AI_ANALYSIS_QUEUE_URL", "value": "<AI_QUEUE_URL>" },
        { "name": "SQS_NOTIFICATIONS_QUEUE_URL", "value": "<NOTIFICATIONS_QUEUE_URL>" },
        { "name": "SQS_WORKFLOW_EVENTS_QUEUE_URL", "value": "<WORKFLOW_QUEUE_URL>" },
        { "name": "STEP_FUNCTIONS_RELIEF_ARN", "value": "<SFN_ARN>" },
        { "name": "STEP_FUNCTIONS_HTTP_CONNECTION_ARN", "value": "<CONNECTION_ARN>" },
        { "name": "BEDROCK_MODEL_ID", "value": "anthropic.claude-3-5-sonnet-20240620-v1:0" },
        { "name": "LOCATION_PLACE_INDEX", "value": "warmthos-place-index" },
        { "name": "LOCATION_ROUTE_CALCULATOR", "value": "warmthos-route-calculator" },
        { "name": "COGNITO_USER_POOL_ID", "value": "<COGNITO_POOL_ID>" },
        { "name": "COGNITO_CLIENT_ID", "value": "<COGNITO_CLIENT_ID>" },
        { "name": "COGNITO_ISSUER", "value": "https://cognito-idp.<REGION>.amazonaws.com/<COGNITO_POOL_ID>" }
      ],
      "secrets": [
        { "name": "INTERNAL_SERVICE_SECRET", "valueFrom": "<SECRET_ARN>:password::" }
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/warmthos/aws/<SERVICE>",
          "awslogs-region": "<REGION>",
          "awslogs-stream-prefix": "ecs"
        }
      }
    }
  ]
}
```

### Service URLs

Use **Service Connect** internal names for gateway, auth, relief-core,
ai-agent, admin-audit, notification:

| Placeholder | Value |
|---|---|
| `<AUTH_SERVICE_URL>` | `http://auth.warmthos.local:3001` |
| `<RELIEF_SERVICE_URL>` | `http://relief-core.warmthos.local:3002` |
| `<AI_SERVICE_URL>` | `http://ai-agent.warmthos.local:3003` |
| `<ADMIN_SERVICE_URL>` | `http://admin-audit.warmthos.local:3004` |
| `<NOTIFICATION_SERVICE_URL>` | `http://notification.warmthos.local:3005` |

**Exception — `workflow-runner`:** Step Functions runs outside the VPC, so set
its `<RELIEF_SERVICE_URL>` and `<AI_SERVICE_URL>` to the public ALB
`http://<ALB_DNS>` (HTTPS later). Its other URL values are unused.

---

## Part 15 — ECS services

**Service:** ECS → cluster `warmthos-aws` → Services → Create (×7).

Common:
- Launch type **FARGATE**, task def `warmthos-aws-<svc>` (latest)
- Service name `warmthos-<svc>`, **Desired tasks 1**
- Network: VPC `warmthos`, **2 private subnets**, SG `warmthos-aws-ecs`,
  public IP **OFF**
- **Service Connect**: enable, discovery name `<svc>`, namespace
  `warmthos.local`, port from Part 14 (create the namespace on the first service)
- **Load balancer** — attach only to these four:

| Service | Target group |
|---|---|
| gateway | `warmthos-aws-gateway` |
| relief-core | `warmthos-aws-relief-core` |
| ai-agent | `warmthos-aws-ai-agent` |
| admin-audit | `warmthos-aws-admin-audit` |

`auth`, `notification`, `workflow-runner` use Service Connect only (no ALB).

Wait until all 7 show **running = desired = 1**. If a task stops, check its
**Logs** (usually image not pushed, wrong secret ARN, or missing IAM).

---

## Part 16 — ElastiCache Redis

**Service:** ElastiCache → Redis OSS caches → Create.

- Name `warmthos-redis`, engine **Redis OSS 7.x**, cluster mode **Disabled**,
  node `cache.t3.micro`, replicas 0
- VPC `warmthos`, subnet group of **private** subnets, SG `warmthos-aws-ecs`
- Encryption in transit **on** (use `rediss://`), at rest on
- Copy the **primary endpoint**.

Create new revisions of the **gateway** and **relief-core** task definitions
adding `REDIS_URL=rediss://<endpoint>:6379` and `REDIS_KEY_PREFIX=warmthos:`,
then update those two services.

---

## Part 17 — Frontend hosting

**Service:** S3 + CloudFront.

1. Create bucket `warmthos-frontend` (block public access ON).
2. Create `.env.production` at the **repo root**:

```
VITE_API_BASE_URL=https://api.<your-domain>/api
VITE_AWS_REGION=us-east-1
VITE_COGNITO_USER_POOL_ID=<pool id>
VITE_COGNITO_CLIENT_ID=<client id>
VITE_AUTH_MODE=aws
```

3. Build and upload:

```bash
cd frontend && npm ci && npm run build && cd ..
aws s3 sync frontend/dist s3://warmthos-frontend --delete
```

4. **CloudFront → Create distribution**: origin `warmthos-frontend` (Origin
   access control), redirect HTTP→HTTPS, default root `index.html`, custom
   errors **403/404 → /index.html (200)**.
5. Set the gateway task `CORS_ORIGIN` to your frontend URL (new revision +
   update service).
6. Add the frontend URL to the Cognito app client callbacks and the S3 CORS
   `AllowedOrigins`.

---

## Part 18 — HTTPS (optional)

1. **ACM** (same region) → request a public cert for `api.<your-domain>`,
   validate via DNS.
2. ALB → Listeners → add **HTTPS :443** (cert), default **Forward** to gateway;
   re-add the 3 path rules from Part 10.3.
3. Change **HTTP :80** default action to **Redirect to HTTPS**.
4. Update the endpoints that leave the VPC to `https://api.<your-domain>`:
   EventBridge API destinations and `workflow-runner`'s relief/AI URLs. Leave all
   other service URLs on the internal Service Connect names.

---

## Part 19 — Monitoring

**Service:** CloudWatch + SNS (monitoring only).

1. **SNS → Create topic** `warmthos-alerts` → add an **Email** subscription →
   confirm from your inbox.
2. **CloudWatch → Alarms → Create**:
   - Each DLQ: `ApproximateNumberOfMessagesVisible > 0`
   - ALB: `HTTPCode_Target_5XX_Count` and `HTTPCode_ELB_5XX_Count` spikes
   - Step Functions: `ExecutionsFailed > 0`
   - Action: publish to `warmthos-alerts`.

---

## Part 20 — Verify

1. ECS cluster shows all 7 services running 1/1.
2. Health:
   - `http://<ALB_DNS>/health`
   - `http://<ALB_DNS>/api/health/services`
3. Log in to the frontend as the admin from Part 6.
4. Submit a relief request as a citizen → a message appears in
   `warmthos-ai-analysis-queue` → a Step Functions execution starts → AI
   produces a recommendation (`PENDING_APPROVAL`) → approve as admin →
   inventory reserved, assignment created, citizen notified, execution
   **Succeeded**.
5. DLQs stay at **0** messages.
6. Scheduled EventBridge rules run and return 2xx (Rules → Monitoring).

---

## Appendix — Names

| Kind | Name |
|---|---|
| S3 (single bucket) | `warmthos-aws-storage` (prefixes: `relief-attachments/`, `ngo-documents/`, `delivery-proofs/`, `audit-reports/`) |
| SQS | `warmthos-ai-analysis-queue` (+dlq), `warmthos-notifications-queue` (+dlq), `warmthos-workflow-events-queue` (+dlq) |
| SNS | `warmthos-alerts` (monitoring only) |
| OpenSearch/NAT/etc. | per Parts 1 & 16 |

For automation of all of the above, see [`infra/terraform/`](../infra/terraform/).
