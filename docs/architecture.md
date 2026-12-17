# Architecture

## 1. Overview

WarmthOS follows a microservices, event-driven architecture. Each backend
service is independently developed, tested, containerised, and deployable.
Two runtime modes are supported, selected by a single environment variable
`APP_ENV`:

| Concern | `APP_ENV=local` | `APP_ENV=aws` |
|---|---|---|
| AWS SDK endpoint | LocalStack (`AWS_ENDPOINT_URL`, `http://localstack:4566` in Docker / `http://localhost:4566` outside) | real AWS (endpoint unset) |
| Auth | local HS256 JWT (`JWT_SECRET`, `JWT_EXPIRES_IN`); gateway `authMode=local` | Amazon Cognito JWKS verification; gateway `authMode=aws`; `VITE_AUTH_MODE=aws` |
| AI | deterministic mock (`AI_MODE=mock`, default locally); `AI_MODE=bedrock` can be enabled | Amazon Bedrock via Strands Agents (`AI_MODE=bedrock`, default) |
| Location | Haversine fallback | Amazon Location Service (geocode + route; Haversine fallback on failure) |
| Workflow | in-process Workflow Runner polling SQS; `infra/scripts/sqs-to-stepfunctions.mjs` available for Step Functions parity | AWS Step Functions (`waitForTaskToken` human approval); EventBridge scheduled checks; SQS queues + DLQs |
| Messaging | LocalStack SQS | real SQS |
| Frontend hosting | Docker + nginx, or Vite dev server | AWS Amplify + CloudFront (or S3 + CloudFront; see CI `deploy.yml`) |
| Backend hosting | docker-compose | ECS Fargate + ALB + ECR |
| Persistence | LocalStack DynamoDB + S3 + real Redis in Docker | DynamoDB + S3 + ElastiCache Redis (must be supplied; not provisioned by baseline Terraform) |

Repository entry points: `docker-compose.yml` (local full stack),
`docker-compose.aws.yml` (override to run containers against real AWS),
`infra/terraform/` (AWS infrastructure baseline), `.github/workflows/`
(CI/CD), `infra/step-functions/relief-workflow.asl.json` (workflow),
`infra/eventbridge/rules.json` (scheduled checks),
`infra/localstack/init-aws.sh` (local resource bootstrap).

## 2. Layers

1. **Client layer.** React SPA for CITIZEN, NGO, VOLUNTEER, ADMIN roles.
2. **Frontend & identity.** Vite + nginx locally; Amplify + CloudFront in AWS;
   Cognito (AWS) or local JWT (local); AWS Amplify SDK `Authenticator`-style
   flows implemented in `frontend/src/config/amplify.js` with local fallback.
3. **Traffic management.** Application Load Balancer in AWS; nginx +
   docker-compose port mapping locally. Gateway `:3000` is the single API
   entry point at `/api`.
4. **Application layer.** Six standalone Node.js services + Python AI service +
   Workflow Runner on ECS Fargate (AWS) or Docker (local). In AWS the runner
   is the SQS→Step Functions bridge.
5. **AI & workflow layer.** Strands Agents SDK, Amazon Bedrock, SQS, Step
   Functions, EventBridge; human approval; backend re-validation.
6. **Data layer.** DynamoDB, S3, Redis, SQS, Secrets Manager.
7. **Security & monitoring.** IAM per-service task roles, JWT/Cognito,
   correlation IDs, CloudWatch logs + alarms, optional X-Ray, immutable audit
   logs, S3 presigned URLs, SQS DLQs, rate limiting, internal service secret.

## 3. Components

### Backend microservices (see [services.md](./services.md))

```text
backend/
  gateway/              API Gateway Service (Node.js, :3000)
  services/
    auth/               Auth & Profile Service (Node.js, :3001)
    relief-core/        Relief Core Service (Node.js, :3002)
    ai-agent/           AI Agent Service (Python FastAPI + Strands, :3003)
    admin-audit/        Admin / Audit Service (Node.js, :3004)
    notification/       Notification Service (Node.js, :3005)
    workflow-runner/    Workflow runner (Node.js, :3006; local poller or SQS→Step Functions bridge)
frontend/               React + Tailwind SPA (:5173, nginx :80 in Docker)
infra/                  LocalStack, Step Functions, EventBridge, IAM,
                        monitoring, secrets templates, Terraform, scripts
```

### Request pipeline

```text
Browser (React)
  → Gateway (auth verify, strip client identity headers, inject verified
       identity headers, correlation id, rate limit, optional X-Ray, proxy)
  → Auth / Relief Core / AI Agent / Admin Audit / Notification
  → DynamoDB / S3 / Redis / SQS
  → Workflow (local Workflow Runner | AWS Step Functions)
  → AI Agent (Strands + Bedrock | deterministic mock)
  → Backend re-validation (matchingValidationService + inventory atomic reserve)
  → Human approval (Admin or authorized NGO; Step Functions task token)
  → Assignment (volunteer lifecycle, S3 proof, notifications, audit)
```

## 4. Core data flow — citizen submits a blanket request

(Concrete end-to-end walkthrough; verified by `infra/scripts/e2e-local.mjs`.)

1. **Authentication.** Citizen logs in (local JWT or Cognito); JWT issued;
   `sub`, `email`, `role`, `ngoIds` claims.
2. **Submission.** Citizen `POST /api/relief/requests` with `region`,
   `assistanceType` (`BLANKETS | CLOTHES | FOOD | MEDICINES | SHELTER`),
   `quantity`, `urgency`, `description`, optional location; optional photos
   uploaded to S3 via presigned `POST /api/relief/requests/:id/upload-url`.
3. **Relief Core validation + storage.** Zod schema validation; geocode /
   location enrichment (Amazon Location in AWS; Haversine fallback locally);
   request `SUBMITTED` stored in `warmthos-relief-requests`; `REQUEST_SUBMITTED`
   + `AI_ANALYSIS_REQUESTED` events; `AI analysis job` published to SQS
   `warmthos-ai-analysis-queue`; `REQUEST_SUBMITTED` notification.
4. **Workflow.** Step Functions (AWS) or Workflow Runner (local) receives
   `{ requestId }`.
   - `ValidateRequest`
   - `AIAnalysis` → `POST /api/ai/analyze-request`
   - `CheckInventory`
   - `HumanApproval` (`.waitForTaskToken`; local runner keeps request in
     `PENDING_APPROVAL`)
   - `AssignResources` (single source of reserve+assign+approve notification)
   - `NotifyFailure` on any caught error
5. **AI analysis.** AI Agent reads request, regional inventory, eligible
   verified NGOs (within coverage radius + category + distance), available
   volunteers; returns strict `Recommendation` JSON: `assistanceType`,
   `urgency`, `priorityScore`, `reasoning`, `rankedNgos`, `candidateVolunteers`,
   `model`. Recommendation stored in `warmthos-recommendations`; request
   `PENDING_APPROVAL`; citizen + NGO notifications.
6. **Backend re-validation.** On approval, `matchingValidationService` re-checks:
   - `request_eligible` (status `SUBMITTED | AI_ANALYZED | PENDING_APPROVAL`,
     quantity > 0)
   - `ngo_exists`, `ngo_verified` (`VERIFIED`)
   - `within_coverage` (distance to NGO ≤ `coverageRadiusKm`, Amazon Location
     route in AWS / Haversine locally; missing coordinates fail)
   - `inventory_sufficient` (`availableQuantity >= quantity`, real-time)
   - `volunteer_available` (region + `AVAILABLE`, matching `volunteerId` /
     `vol_<userId>` aliases)
7. **Approval.** Admin (or authorized NGO scope) `POST
   /api/admin/recommendations/:requestId/approve` with `ngoId`, `volunteerId`;
   optional `taskToken` (recorded server-side by the admin-audit
   workflow-events consumer). When a task token is present, Admin only calls
   `SendTaskSuccess`, and Step Functions `AssignResources` performs the single
   Relief Core `/internal/relief/approve` (re-validation + **atomic inventory
   reserve** via conditional DynamoDB update `availableQuantity >= :qty`,
   history entry, reservation released on cancel / fulfilled on delivery,
   `Assignment` created, approval notification). Without a token
   (local/direct), Admin calls relief approve inline. Immutable audit record
   written. Rejection marks request `REJECTED` with reason + audit +
   notification + `SendTaskFailure` when a token is present.
8. **Fulfillment.** Volunteer picks up assigned work; assignment lifecycle
   `ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED`; delivery proof photo
   uploaded to S3 via presigned proof URL; on `DELIVERED` inventory reservation
   converts to fulfilled + history; request `DELIVERED`; notifications; audit.
   `CANCELLED` releases reservations.
9. **Scheduled checks (EventBridge / local triggers).** Pending-request SLA
   check (`warmthos-pending-request-sla`, 15 min); expired / unclaimed
   assignment escalation (`warmthos-expired-assignment-check`, 30 min);
   regional low-stock check (`warmthos-low-inventory-check`, 6 h). All write
   audit + notification events, with windowed `eventId`s so runs within a
   window dedupe while later windows re-alert.

## 5. Communication patterns

**Synchronous (HTTP/REST):** Frontend→Gateway; Gateway→services; Auth→(DDB/S3);
Relief Core→Auth internal; Relief Core→SQS; AI Agent→Relief Core internal read
tools; AI Agent→Auth internal read tools; Admin→Relief Core internal
approve/reject; Admin→Auth internal NGO verify; Admin→Step Functions callbacks;
Notification→DynamoDB. Internal endpoints require `x-internal-secret`;
identity headers `x-user-id`, `x-user-role`, `x-user-email`, `x-ngo-ids`,
`x-correlation-id`, `x-internal-secret` are injected by the gateway after
stripping any client-supplied values.

**Asynchronous:** SQS `warmthos-ai-analysis-queue`, `warmthos-notifications-queue`,
`warmthos-workflow-events-queue` (+ per-queue DLQ, `maxReceiveCount=3`);
Notification service consumes `warmthos-notifications-queue`, writes in-app
notifications, `warmthos-processed-events` conditional put
(`attribute_not_exists(eventId)`) for idempotency.
Step Functions `waitForTaskToken`. EventBridge scheduled rules. See
[workflow.md](./workflow.md).

## 6. Request statuses

```text
Request:   SUBMITTED → PENDING_APPROVAL → ASSIGNED → IN_TRANSIT → DELIVERED
                          └────────────→ REJECTED
           ASSIGNED/IN_TRANSIT → CANCELLED
Assignment (separate record): ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED
                              └(any active state)→ CANCELLED
```
Note: `ASSIGNED → PICKED_UP` on the assignment does not change the request
status; request moves `ASSIGNED → IN_TRANSIT` when the assignment is
`IN_TRANSIT`. `AI_ANALYZED` is accepted by matching validation but requests
are placed in `PENDING_APPROVAL` after AI analysis. `REQUEST_SUBMITTED`,
`AI_ANALYSIS_COMPLETED`, `REQUEST_APPROVED`, `REQUEST_REJECTED`,
`ASSIGNMENT_CREATED`, `DELIVERY_COMPLETED`, `NGO_RECOMMENDATION`, and others
are **event** names, not request statuses. See [data-model.md](./data-model.md).

Assistance categories: `BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`.
Urgency: `LOW | MEDIUM | HIGH | CRITICAL`.
Roles: `CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`.
Volunteer availability: `AVAILABLE | BUSY | OFFLINE`.
NGO verification: `PENDING | VERIFIED | REJECTED`.

## 7. Security

- Cognito (AWS) or local JWT; JWT validation at gateway; `Bearer` tokens.
- Role-based access control per route (`ADMIN`, `NGO`, `VOLUNTEER`, `CITIZEN`;
  `ADMIN` + authorized `NGO` scopes for approval; NGO inventory scoping by
  `ngoIds`; NGO document downloads restricted; volunteer actions restricted to
  assigned volunteer).
- Client-supplied identity headers stripped; verified identity injected.
- `INTERNAL_SERVICE_SECRET` on all internal + AI + workflow calls.
- IAM least-privilege per service (`infra/iam/*.json`, Terraform
  `aws_iam_role.task[*]`, `aws_iam_role.task_execution`,
  `aws_iam_role.step_functions`, `aws_iam_role.eventbridge_api_destination`;
  separate `infra/iam/` policy documents per service).
- Secrets templates (`infra/secrets/*.template.json`); Secrets Manager
  references; `.env` for local only. Never commit real secrets.
- S3 presigned URLs with expiry (`S3_PRESIGN_EXPIRES_SEC`, default 900);
  bucket CORS; private buckets.
- Request validation (Zod / Pydantic); error envelope `{ error: { code,
  message, correlationId } }`; correlation id propagation
  (`x-correlation-id`); rate limiting per IP/user; helmet; CORS allowlist.
- **AI safety:** AI has read-only approved tools; never performs consequential
  writes; backend validation + human approval gate assignments; no invented
  facts (grounded fallback); recommendations marked with `model`.
- **Audit:** immutable append-only audit records for verification, approval,
  rejection, assignment, inventory, scheduled checks, exports; JSON + CSV
  exports to S3 with presigned download URLs.
- Never expose `JWT_SECRET`, `INTERNAL_SERVICE_SECRET`, AWS keys, Bedrock
  credentials; never commit `.env` contents in new commits. (Note: a local
  `.env` with development placeholders is currently tracked in repository
  history; do not extend that pattern.)

## 8. Scalability & reliability

- Independent ECS services scale separately; ALB distributes traffic; health
  checks `/health` + `/api/health/services`.
- SQS buffers background workloads; DLQs + retry; `maxReceiveCount=3`;
  Step Functions `Retry` + `Catch`; EventBridge scheduled retries.
- DynamoDB on-demand/pay-per-request scalable; conditional atomic inventory
  reservation prevents oversell; per-request recommendation/assignment keys;
  GSIs for query patterns.
- Redis caches regional inventory summaries (best-effort; correctness does not
  depend on cache); rate limiting.
- S3 durable storage; CloudFront static acceleration; CloudWatch logs/metrics/
  alarms (DLQ > 0, ALB 5xx, Step Functions failures, error logs); X-Ray
  optional (`ENABLE_XRAY=true`); correlation IDs.
- **AI accuracy caveats:** LLM output is recommendation-only; deterministic
  backend validation is authoritative; grounded deterministic fallback;
  human approval; calibrated `priorityScore`; no silent hallucination.
- **Remaining reliability gaps:** see [remaining-work.md](./remaining-work.md)
  (notably ElastiCache not provisioned in baseline Terraform, HTTPS/ACM +
  CloudFront/Amplify pending, real-AWS end-to-end verification).

## 9. Deployment

Local: `docker compose up -d --build`; frontend `http://localhost:5173`;
gateway `http://localhost:3000/api`; health `http://localhost:3000/health`.

AWS (Terraform baseline + GitHub Actions `deploy.yml`):

```text
GitHub → tests → Docker build → Amazon ECR → ECS Fargate rolling deploy
            → ALB routing (/api/auth,/api/relief,/api/ai,/api/admin,
                           /api/notifications,/internal/* …)
            → frontend build → AWS Amplify / CloudFront or S3 + CloudFront
```

ECS services provisioned by Terraform: `gateway`, `auth`, `relief-core`,
`ai-agent`, `admin-audit`, `notification`, `workflow-runner` (the latter in
`WORKFLOW_TRIGGER_MODE=stepfunctions` as the SQS→Step Functions bridge).
Environment variables are injected
by Terraform / Compose; secrets must come from Secrets Manager / repository
secrets, not committed files. `docker-compose.aws.yml` runs the same containers
against real AWS with LocalStack + local Redis disabled.
Optional `deployment_docker.yml` GitHub workflow deploys Docker Compose to a
VPS over SSH.

## 10. What is actually implemented vs. planned

The root `Readme.md` describes the target AWS architecture. What is verified
working locally (unit tests + `e2e-local` + manual health checks, this repo
checkout): all six backend services + workflow runner, full relief lifecycle
end-to-end in `APP_ENV=local`, `AI_MODE=mock`, LocalStack + Redis, frontend
production build. `AI_MODE=bedrock`, `APP_ENV=aws`, Cognito, real Amazon
Location, real Step Functions are coded but require real AWS
credentials / resources to verify; `infra/scripts/e2e-test.mjs` targets AWS
mode. Honest gaps are listed in [remaining-work.md](./remaining-work.md).
