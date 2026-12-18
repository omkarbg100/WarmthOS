# Architecture

## 1. Overview

WarmthOS runs as a small application:

- **Frontend:** React + Vite SPA (`frontend/`) for citizens, NGOs, volunteers,
  and admins.
- **Unified API:** Node.js/Express service (`backend/api/`) owning auth,
  relief, admin/audit, notifications, inventory, assignments, and in-process
  events.
- **AI agent:** Python FastAPI service (`backend/ai-agent/`) using Strands
  Agents and Amazon Bedrock in AWS mode, or deterministic mock behavior
  locally.
- **Local infrastructure:** LocalStack provides DynamoDB, S3, and Secrets
  Manager. Redis, SQS/SNS, Step Functions, EventBridge, and the old
  gateway/workflow-runner services are not part of the current runtime.
- **Deployed infrastructure:** S3 + CloudFront + AWS WAF for the frontend,
  ALB + ECS Fargate + ECR for the API/agent, and Cognito, DynamoDB, S3,
  Amazon Location, Secrets Manager, and CloudWatch for supporting services.

| Concern | `APP_ENV=local` | `APP_ENV=aws` |
|---|---|---|
| AWS SDK endpoint | LocalStack (`AWS_ENDPOINT_URL=http://localstack:4566` in Docker / `http://localhost:4566` outside) | real AWS (endpoint unset) |
| Auth | local HS256 JWT (`JWT_SECRET`, `JWT_EXPIRES_IN`) | Amazon Cognito JWKS verification; `VITE_AUTH_MODE=aws` |
| AI | deterministic mock (`AI_MODE=mock`, default locally) | Amazon Bedrock via Strands Agents (`AI_MODE=bedrock`, deployed; zero quotas currently force fallback) |
| Location | Haversine fallback | Amazon Location Service (geocode + route; Haversine fallback on failure) |
| Async work | in-process notification and AI dispatch | in-process notification and AI dispatch |
| Frontend hosting | Docker + nginx, or Vite dev server | S3 + CloudFront + AWS WAF (Terraform-managed) |
| Backend hosting | Docker Compose | ECS Fargate + ALB + ECR |
| Persistence | LocalStack DynamoDB + S3 + Secrets Manager | DynamoDB + S3 + Secrets Manager |
| Cache | in-process TTL cache | in-process TTL cache |

Key files: `docker-compose.yml` (local full stack),
`docker-compose.aws.yml` (local containers against real AWS),
`infra/localstack/init-aws.sh` (local resource bootstrap), and
`infra/terraform/` (AWS baseline).

**Current live deployment:** `https://<cloudfront-domain>` (API base
`https://<cloudfront-domain>/api`) in `ap-south-1`. ECS cluster
`warmthos-aws` runs `warmthos-api` and `warmthos-ai-agent` at 1/1 tasks each.
CloudFront distribution `<cloudfront-distribution-id>` fronts S3 and the ALB
`warmthos-aws-alb-419372916.ap-south-1.elb.amazonaws.com`. The environment was
deployed manually with the AWS CLI, and its Cognito user pool contains the
four demo accounts. Seeded data includes 12 verified NGOs, 19 volunteer
profiles, 39 inventory rows, and 7 relief requests.

## 2. AWS deployment topology

```text
Browser
  │ HTTPS
  ▼
AWS WAF (rate-based rule, us-east-1)
  ▼
CloudFront (default HTTPS domain, Terraform-managed)
  ├── default /* ───────────────► S3 frontend bucket (private, OAC)
  └── /api/* ──────────────────► Application Load Balancer (HTTP origin)
                                     ├── /api/ai/* ──► ECS service: ai-agent (:3003)
                                     └── default ────► ECS service: api (:3000)
                                                           │
                     DynamoDB · S3 · Amazon Location · Secrets Manager
                     api ── HTTP + x-internal-secret ──► ai-agent via ALB
                     ai-agent ── internal auth/relief tools ──► api via ALB
```

- Terraform creates the frontend S3 bucket, CloudFront distribution, AWS WAF
  web ACL, ECS cluster/services/task definitions, ALB, target groups, ECR
  repositories, DynamoDB tables, S3 storage bucket, Cognito user pool/client,
  Location resources, Secrets Manager secret, IAM roles, and CloudWatch
  alarms.
- CloudFront serves the SPA and forwards `/api/*` to the ALB with caching
  disabled. It provides HTTPS without requiring a custom domain or ACM
  certificate; AWS WAF is attached to the distribution. The WAF web ACL is
  created in `us-east-1`, as required by CloudFront.
- The ALB is internet-facing in the public subnets and listens on HTTP port
  80; CloudFront is the public HTTPS entry point. It routes `/api/ai` and
  `/api/ai/*` to the `ai-agent` target group and all other paths to the `api`
  target group.
- Both ECS services run in private subnets behind the ALB with IAM task roles.
  `INTERNAL_SERVICE_SECRET` is injected from Secrets Manager. In the current
  deployment, task definitions reference ECR tag `:latest`, which currently
  resolves to images also tagged `7f53d44`.
- CloudFront and ALB access logs/metrics feed CloudWatch alarms for ALB 5xx
  and service error log filters.
- Cognito user pool `<cognito-user-pool-id>` and app client
  `<cognito-app-client-id>` issue ID tokens; the browser talks to Cognito
  directly, then sends the token to the API.

## 3. Request flow

1. **Authentication.** In AWS mode the frontend signs in through Cognito
   Amplify and sends the Cognito ID token as `Authorization: Bearer …`. In
   local mode `POST /api/auth/login` returns a local JWT. The API validates
   tokens and resolves the user's role (`CITIZEN`, `NGO`, `VOLUNTEER`,
   `ADMIN`).
2. **Citizen request.** A citizen submits `POST /api/relief/requests` with
   `region`, `assistanceType`, `quantity`, `urgency`, and `description`.
   Photos use S3 presigned URLs. The request is stored in
   `warmthos-relief-requests`.
3. **AI analysis.** The API dispatches request analysis in-process to
   `POST {AI_SERVICE_URL}/api/ai/analyze-request` with
   `x-internal-secret`. The AI agent reads the request and summary tools via
   the API, then returns a structured recommendation (`assistanceType`,
   `urgency`, `priorityScore`, `reasoning`, `rankedNgos`,
   `candidateVolunteers`, `model`). The API re-validates and stores it; the
   request moves to `PENDING_APPROVAL`. When Bedrock calls are throttled (as
   in the current zero-quota AWS account), the agent returns its grounded
   deterministic fallback and labels it accordingly.
4. **Human approval or open for claim.** An admin or authorized NGO reviews
   recommendations and matching checks, then auto-assigns, approves manually,
   or rejects. Admin auto-assign selects the nearest verified NGO with stock and
   coverage, then the nearest available volunteer to the pickup; NGO auto-assign
   keeps that NGO and selects the nearest available volunteer. Direct approval
   re-validates eligibility, inventory, and volunteer availability, atomically
   reserves both stock and volunteer, and creates an assignment. Opening for
   claim validates NGO eligibility/inventory without requiring a volunteer,
   reserves stock once, stores an `openToken`, and moves the request to
   `OPEN_FOR_CLAIM`. A verified NGO may withdraw its open bundle (returning it
   to `PENDING_APPROVAL` and releasing stock).
5. **Volunteer claim and fulfillment.** An available, unreserved volunteer with
   a profile claims an `OPEN_FOR_CLAIM` bundle atomically
   (`OPEN_FOR_CLAIM → ASSIGNED`), reserving the volunteer and then progressing
   the assignment through `ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED` (or
   `CANCELLED`), uploading proof to S3; the API updates request status,
   inventory, volunteer reservations, notifications, and audit records.
6. **Live board.** The protected `/drives` frontend page (Blanket Run) polls
   `GET /api/relief/blanket-run` for safe operational data: aggregated stock,
   open needs, pending demand, and claimed pickups with progress-event-based
   at-risk flags and read-only backup suggestions. Static drive history moved
   to the public `/past-drives` page.
7. **Notifications and audits.** In-process notifications are written to
   DynamoDB; audit records are append-only and can be exported to S3 as JSON
   or CSV.

There is no SQS, SNS, Step Functions, or EventBridge dependency in the
current runtime. Scheduled relief checks are exposed as API/internal
operations rather than managed workflow orchestration.

## 4. Status and domain values

- Request statuses: `SUBMITTED`, `PENDING_APPROVAL`, `OPEN_FOR_CLAIM`,
  `ASSIGNED`, `IN_TRANSIT`, `DELIVERED`, `REJECTED`, `CANCELLED`.
- Assignment statuses: `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`,
  `CANCELLED`.
- NGO verification: `PENDING`, `VERIFIED`, `REJECTED`.
- Assistance categories: `BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`,
  `SHELTER`.
- Urgency: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`.
- Roles: `CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`.
- Volunteer availability: `AVAILABLE`, `BUSY`, `OFFLINE`.

## 5. Security

- Cognito JWT validation in AWS mode; local HS256 JWTs locally.
- AWS WAF rate-based protection in front of CloudFront; the frontend bucket
  blocks public access and is readable only through CloudFront OAC.
- Role-based access control on API routes, including NGO scoping by `ngoIds`
  and volunteer assignment ownership.
- Internal API and AI calls require `x-internal-secret`. The API strips
  client-supplied identity headers before injecting verified identity.
- AI tools are read-only; recommendations are re-validated by the backend and
  require human approval or open-for-claim before assignment.
- Blanket Run board responses use safe DTOs (no citizen identity/contact,
  descriptions, exact coordinates, open tokens, or other volunteers' IDs) and
  enforce role/NGO-verification checks; actions remain scoped to the owning
  verified NGO or admins, and claims to the assigned volunteer.
- S3 buckets are private; uploads use presigned URLs. DynamoDB tables use
  server-side encryption and point-in-time recovery.
- Secrets live in Secrets Manager (AWS) or local placeholders; `.env` and real
  credentials must not be committed.
- Demo role login credentials are frontend build-time values (`VITE_DEMO_*`)
  exposed in the browser bundle. Use dedicated demo accounts only and never
  configure production administrator credentials as demo credentials.
- Rate limiting, helmet security headers, CORS allowlist, Zod/Pydantic
  validation, correlation IDs, and audit logging are implemented in the API
  and AI agent.

## 6. Availability and operations

- ALB health checks target `/health` on both ECS services.
- ECS runs one task per service in the baseline; rolling deployment is
  handled by `deploy.yml` (`aws ecs update-service --force-new-deployment`).
- CloudWatch log groups capture structured API/AI logs; alarms cover ALB 5xx
  and error-log spikes.
- Health endpoints: `GET /health` on API and AI, and
  `GET /api/health/services` on the API.
- DynamoDB is on-demand with PITR; S3 storage has versioning and public
  access blocked.
- The current deployment was verified against real AWS on 2026-12-17: ECS
  services are steady at 1/1, API/AI health and Cognito auth pass, CloudFront
  serves SPA/API routes, and AWS WAF is active.
- Remaining production hardening: Bedrock runtime quotas are zero (AI falls
  back), the CloudFront Free flat-rate plan is not subscribed, custom domain
  and ACM certificate are not configured, the latest demo-seed UI commit has
  not been redeployed, and secrets rotation/coverage work remains. See
  [remaining-work.md](./remaining-work.md), which is historical for the old
  multi-service design, and [aws-setup.md](./aws-setup.md) for the current
  runbook.

## 7. Deployment

Current live environment: `https://<cloudfront-domain>` in
`ap-south-1`. The current release was applied with `AWS_PROFILE=warmthos` from
Terraform plan `tfplan` and deployed manually with the AWS CLI (images pushed
to ECR, ECS services force-deployed, frontend synced to S3, CloudFront
invalidated). `deploy.yml` is available for future automated deployments but
was not used for this release.

Local:

```bash
docker compose up -d --build
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:3000/api`
- API health: `http://localhost:3000/health`

AWS deployment order:

1. Apply `infra/terraform/` with `-var="aws_region=ap-south-1"` (sets up ALB,
   ECS, ECR, S3, CloudFront, AWS WAF, Cognito, DynamoDB, Location, Secrets
   Manager).
2. Read Terraform outputs and populate `.env` / GitHub Actions secrets and
   variables.
3. Push images to ECR and update the ECS services (or let `deploy.yml` do it).
4. Build the frontend with `VITE_API_BASE_URL=https://<cloudfront-domain>/api`
   and sync `frontend/dist` to the frontend S3 bucket (do not use `--delete`
   casually), then invalidate CloudFront.

See [aws-setup.md](./aws-setup.md) and
[`infra/terraform/README.md`](../infra/terraform/README.md) for the detailed
runbook.
