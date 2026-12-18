# WarmthOS — Step-by-Step Build & Execution Plan

> **Current runtime note:** the implementation has been simplified to
> `frontend`, `api`, `ai-agent`, and `localstack` locally; the
> microservice/queue/workflow steps below are historical build notes. The
> deployed AWS stack is live at https://<cloudfront-domain> in
> `ap-south-1` (CloudFront/WAF + S3, ALB + ECS Fargate, Cognito, DynamoDB, S3,
> Location, Secrets Manager, ECR, CloudWatch). See
> [docs/aws-setup.md](./docs/aws-setup.md) for current deployment details and
> [docs/architecture.md](./docs/architecture.md) for the current architecture.

> Based on [`Readme.md`](./Readme.md) and [`WarmthOS_AWS_Architecture (2).drawio`](./WarmthOS_AWS_Architecture%20(2).drawio), structured as strictly independent microservices (`backend/gateway`, `backend/services/*`, `frontend`, `infra`, `.github/workflows`) with no shared backend code layer.
>
> **Current status:** original checkboxes below are the build plan; verified
> implemented-vs-remaining audit, bugs fixed, and prioritized gaps are in
> [`docs/remaining-work.md`](./docs/remaining-work.md). Full docs index:
> [`docs/`](./docs/README.md).

---

## Two-Mode Contract (exactly two runtime modes)

Selected by a single variable `APP_ENV` in the root `.env`. Every service derives its behavior from it — no separate `AUTH_MODE`/`AWS_MODE`/`AI_MODE` drift.

| Concern | `APP_ENV=local` | `APP_ENV=aws` |
|---|---|---|
| AWS SDK endpoint | LocalStack (`AWS_ENDPOINT_URL`) | real AWS (endpoint unset) |
| Auth | local HS256 JWT | Cognito JWKS verification |
| AI | deterministic mock (`AI_MODE=mock`) | Amazon Bedrock via Strands |
| Location | Haversine fallback | Amazon Location Service |
| Workflow | in-process AI dispatch | in-process AI dispatch (no Step Functions) |
| Messaging | in-process events | in-process events (no SQS/SNS) |
| Frontend hosting | Docker + nginx | S3 + CloudFront + AWS WAF |
| Backend hosting | docker-compose | ECS Fargate + ALB + ECR |

Docker entrypoints: `docker-compose.yml` (local full stack) and `docker-compose.aws.yml` (override to run containers against real AWS). Terraform lives in `infra/terraform/`.

---

## Target Project Structure

```text
warmthos/
├── .env
├── .env.example
├── docker-compose.yml
├── .github/workflows/
│   ├── deploy.yml
│   └── deployment_docker.yml
├── infra/
│   ├── localstack/init-aws.sh
│   ├── step-functions/relief-workflow.asl.json
│   ├── eventbridge/rules.json
│   ├── iam/
│   ├── monitoring/
│   └── scripts/e2e-test.mjs
├── backend/
│   ├── gateway/             (Node.js — API Gateway Service, standalone package.json & Dockerfile)
│   │   ├── index.js
│   │   ├── config/env.js
│   │   ├── middleware/ (auth.middleware.js, rateLimiter.middleware.js, correlationId.js)
│   │   ├── routes/gateway.routes.js
│   │   ├── utils/proxyWithHeader.js
│   │   ├── tests/
│   │   └── Dockerfile
│   └── services/
│       ├── auth/            (Node.js — Auth & Profile Service, standalone)
│       ├── relief-core/     (Node.js — Relief Core Service, standalone)
│       ├── ai-agent/        (Python — Strands Agents SDK + Bedrock, standalone)
│       ├── admin-audit/     (Node.js — Admin & Audit Service, standalone)
│       └── notification/    (Node.js — Notification Service, standalone)
└── frontend/
    ├── src/
    │   ├── config/ (amplify.js, api.js)
    │   ├── context/ (AuthContext.jsx)
    │   ├── components/
    │   ├── pages/ (auth/, citizen/, ngo/, volunteer/, admin/)
    │   └── App.jsx
    ├── public/
    ├── package.json
    └── Dockerfile
```

---

## Step-by-Step Execution Plan

### Step 1 — Project Setup, Environment & Local AWS Infrastructure
Build the project foundation, environment contracts, and local AWS emulation so every service can run and test locally and in Docker.

- [x] **1.1 Single Root Environment Configuration (`.env` / `.env.example` / `.env.aws.example`)**
  - Use a **single root `.env` (and `.env.example`)** for the entire project. `APP_ENV=local|aws` is the only mode switch.
  - Each independent service loads the single root `.env` directly (`dotenv` in Node.js / `python-dotenv` in Python), `docker-compose.yml` passes `env_file: ./.env`, and `frontend/vite.config.js` sets `envDir: '..'`.
  - Define all WarmthOS variables in one place:
    - Ports (`FRONTEND_PORT=5173`, `GATEWAY_PORT=3000`, `AUTH_PORT=3001`, `RELIEF_PORT=3002`, `AI_PORT=3003`, `ADMIN_PORT=3004`, `NOTIFICATION_PORT=3005`).
    - Frontend Vite variables (`VITE_API_BASE_URL`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`, `VITE_AWS_REGION`, `VITE_AUTH_MODE`).
    - AWS & LocalStack settings (`AWS_REGION`, `AWS_ENDPOINT_URL`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `BEDROCK_MODEL_ID`, `LOCATION_PLACE_INDEX`, `LOCATION_ROUTE_CALCULATOR`).
    - DynamoDB table names, S3 bucket names, SQS queue URLs, SNS topic ARN, Step Functions state machine ARN, Redis URL, and `INTERNAL_SERVICE_SECRET`.
- [x] **1.2 Local Docker Compose & AWS Resource Bootstrap**
  - Write `docker-compose.yml` running **LocalStack** (DynamoDB, S3, SQS, SNS, Step Functions, EventBridge, Secrets Manager), **Redis**, all **6 independent backend microservices**, and **frontend**.
  - Write `infra/localstack/init-aws.sh` to create:
    - DynamoDB tables + GSIs (`warmthos-users`, `warmthos-ngos`, `warmthos-volunteers`, `warmthos-relief-requests`, `warmthos-inventory`, `warmthos-inventory-history`, `warmthos-recommendations`, `warmthos-assignments`, `warmthos-audit-logs`, `warmthos-notifications`, `warmthos-processed-events`).
    - S3 bucket (`warmthos-storage`, one bucket with `relief-attachments/`, `ngo-documents/`, `delivery-proofs/`, `audit-reports/` prefixes).
    - SQS queues + Dead-Letter Queues (`maxReceiveCount=3`): `warmthos-ai-analysis-queue` (+ DLQ), `warmthos-notifications-queue` (+ DLQ), `warmthos-workflow-events-queue` (+ DLQ).
    - SNS topic (`warmthos-alerts`).

---

### Step 2 — API Gateway Service (`backend/gateway/`)
Build the standalone Node.js API Gateway that sits behind the Application Load Balancer (ALB).

- [ ] **2.1 Config, Server & Middleware Pipeline (`index.js`, `config/env.js`)**
  - Load the single root `.env` and validate gateway configuration.
  - Configure Express, `helmet`, `cors`, `x-correlation-id` injection, CloudWatch-ready JSON request logging, and optional AWS X-Ray tracing.
  - Strip untrusted client-supplied identity headers (`x-user-id`, `x-user-role`, `x-user-email`, `x-internal-secret`) before auth runs.
- [ ] **2.2 Cognito JWT Verification & Redis Rate Limiting**
  - `middleware/auth.middleware.js`: Verify Amazon Cognito JWT (JWKS in AWS mode; local JWT secret when `AUTH_MODE=local`) and populate `req.user` (`sub`, `email`, `role`, `ngoIds`).
  - `middleware/rateLimiter.middleware.js`: Redis-backed rate limiter per IP/user (with graceful in-memory fallback for unit tests).
- [ ] **2.3 Path-Based Microservice Routing & Health Checks**
  - Forward verified identity headers (`x-user-id`, `x-user-role`, `x-user-email`, `x-ngo-ids`, `x-correlation-id`, `x-internal-secret`) via `utils/proxyWithHeader.js`:
    - `/api/auth/*` → Auth & Profile Service (`:3001`)
    - `/api/relief/*` → Relief Core Service (`:3002`)
    - `/api/ai/*` → AI Agent Service (`:3003`)
    - `/api/admin/*` → Admin / Audit Service (`:3004`)
    - `/api/notifications/*` → Notification Service (`:3005`)
  - Expose `GET /health` (for ALB target health checks) and `GET /api/health/services` (aggregated downstream health).
- [ ] **2.4 Standalone Container & Tests**
  - Write standalone `package.json`, `Dockerfile`, and unit/integration tests (`tests/gateway.test.js`) for JWT rejection, header stripping, rate limiting, and proxy routing.

---

### Step 3 — Auth & Profile Service (`backend/services/auth/`)
Independently manage application-level user profiles, roles, preferences, NGO profiles, and volunteer profiles paired with Amazon Cognito.

- [ ] **3.1 Standalone Setup & Repository Layer (DynamoDB)**
  - Standalone `package.json`, root `.env` loader, logger, correlation/internal-auth middleware.
  - `repositories/userRepository.js` (`warmthos-users`: PK `userId`, GSI `email-index`).
  - `repositories/ngoRepository.js` (`warmthos-ngos`: PK `ngoId`, GSI `region-status-index`).
  - `repositories/volunteerRepository.js` (`warmthos-volunteers`: PK `volunteerId`, GSI `region-availability-index`).
- [ ] **3.2 Business Logic & Validation**
  - `validators/authValidator.js` (Zod schemas for user profile, preferences, NGO registration, volunteer onboarding).
  - `services/authService.js`:
    - Sync/register Cognito users into DynamoDB (`CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`) and issue local dev JWTs when `AUTH_MODE=local`.
    - Profile retrieval/updates and user notification preferences.
    - NGO registration + S3 presigned URL generation for verification documents (`PENDING` until Admin approval).
    - Volunteer profile creation + availability toggling (`AVAILABLE | BUSY | OFFLINE`).
- [ ] **3.3 Routes, Controllers, Container & Tests**
  - Public/protected endpoints under `/api/auth/*` (`/sync`, `/register`, `/login`, `/me`, `/ngos`, `/ngos/:ngoId`, `/volunteers/profile`, `/volunteers/availability`).
  - Internal endpoints (`/internal/auth/users/:userId`, `/internal/auth/ngos/:ngoId`, `/internal/auth/ngos/:ngoId/verify`, `/internal/auth/ngos/nearby`, `/internal/auth/volunteers`).
  - Write standalone `Dockerfile` and tests (`tests/auth.test.js`).

---

### Step 4 — Relief Core Service (`backend/services/relief-core/`)
Implement the standalone primary domain microservice handling relief requests, inventory, matching validation, volunteer assignments, S3 media, Redis caching, Location Service, and SQS/Step Functions events.

- [ ] **4.1 Standalone Setup & Repository Layer (DynamoDB)**
  - Standalone `package.json`, root `.env` loader, logger, Redis client, S3/SQS/Location SDK clients.
  - `repositories/requestRepository.js` (`warmthos-relief-requests` + GSIs `citizenId-createdAt-index`, `region-status-index`, `status-priority-index`).
  - `repositories/inventoryRepository.js` (`warmthos-inventory` + `warmthos-inventory-history`) using conditional DynamoDB updates (`ConditionExpression: "availableQuantity >= :qty"`) for atomic stock reservation.
  - `repositories/recommendationRepository.js` (`warmthos-recommendations`).
  - `repositories/assignmentRepository.js` (`warmthos-assignments` + GSIs `volunteerId-status-index`, `status-createdAt-index`).
- [ ] **4.2 Core Services**
  - `services/requestService.js`: Validate request, geocode/enrich via Amazon Location Service (with Haversine fallback locally), save `SUBMITTED` request to DynamoDB, generate S3 presigned upload URLs for photos, publish AI analysis job to **SQS** (`warmthos-ai-analysis-queue`).
  - `services/inventoryService.js`: Upsert/restock NGO supplies, Redis-cached regional stock summaries, atomic `reserve`, `release`, and `fulfill` stock operations with audit history.
  - `services/matchingValidationService.js`: Deterministic backend validation of AI recommendations (verifies NGO `VERIFIED` status, real-time stock sufficiency, Location Service distance within coverage radius, and request eligibility).
  - `services/assignmentService.js`: Create volunteer assignments on human approval, track lifecycle (`ASSIGNED` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED`), generate S3 presigned URLs for delivery proof photos, and publish events to `warmthos-notifications-queue`.
- [ ] **4.3 Routes, Container & Tests**
  - Endpoints under `/api/relief/*` (`/requests`, `/requests/:id`, `/requests/:id/upload-url`, `/inventory/:ngoId`, `/inventory/summary/regional`, `/recommendations`, `/assignments`, `/assignments/:id/status`, `/assignments/:id/proof-url`).
  - Internal endpoints under `/internal/relief/*` for AI Agent read tools, Step Functions tasks, and Admin/Audit approval callbacks.
  - Write standalone `Dockerfile` and tests (`tests/reliefCore.test.js`) including concurrent/conditional reservation checks.

---

### Step 5 — AI Agent Service (`backend/ai-agent/` — Python + Strands Agents SDK + Amazon Bedrock)
Build the standalone Python AI service that analyzes requests and produces grounded, explainable recommendations without performing consequential writes.

- [ ] **5.1 FastAPI App & Bedrock Setup**
  - `requirements.txt`: `fastapi`, `uvicorn`, `strands-agents`, `boto3`, `pydantic`, `httpx`, `python-dotenv`, `aws-xray-sdk`, `pytest`.
  - `app/config.py`: Loads root `.env` (`BEDROCK_MODEL_ID`, service URLs, `INTERNAL_SERVICE_SECRET`, and deterministic `AI_MODE=mock` fallback for offline testing).
- [ ] **5.2 Approved Backend Agent Tools (`app/tools/`)**
  - `get_relief_request(request_id)` → calls Relief Core internal read API.
  - `get_regional_inventory(region, category)` → calls Relief Core inventory summary API.
  - `find_eligible_ngos(latitude, longitude, region, category)` → calls Auth/Profile + Relief Core + distance calculation.
  - `find_available_volunteers(region)` → calls Auth/Profile internal volunteer API.
- [ ] **5.3 Strands Agents & API Endpoints (`app/agents/`, `app/main.py`)**
  - `POST /api/ai/analyze-request` (called by Step Functions / SQS worker / API Gateway):
    - Classifies assistance type (`BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`).
    - Evaluates urgency & recommends priority score + transparent reasoning.
    - Recommends ranked NGOs and candidate volunteers using tool outputs.
    - Returns strict Pydantic-validated recommendation JSON.
  - `POST /api/ai/assistant`: Natural-language operational summary / Q&A endpoint for NGOs and Admins using approved read tools.
- [ ] **5.4 Standalone Container & Tests**
  - Write `Dockerfile` and `tests/test_ai_agent.py` mocking Bedrock and backend HTTP tools.

---

### Step 6 — Admin / Audit Service (`backend/services/admin-audit/`)
Implement the standalone administrative governance service for NGO verification, human-in-the-loop approval of AI recommendations/assignments, operational monitoring, and audit trail exports.

- [ ] **6.1 Standalone Setup & Repository Layer (DynamoDB & S3)**
  - Standalone `package.json`, root `.env` loader, Step Functions / S3 / SQS / DynamoDB clients.
  - `repositories/auditRepository.js` (`warmthos-audit-logs`: PK `auditId`, GSIs `actorId-createdAt-index`, `entityId-createdAt-index`).
  - S3 export helper to generate and store operational/audit CSV & JSON reports with presigned download URLs.
- [ ] **6.2 Governance & Human-in-the-Loop Flows**
  - `services/adminService.js`:
    - Review pending NGOs and verification documents (S3), approve/reject via Auth Service internal API, and log audit record.
    - Review AI-analyzed requests (`PENDING_APPROVAL`) and execute human-in-the-loop **Approve** or **Reject**:
      - Calls Relief Core to re-validate rules, atomically reserve inventory, and create volunteer assignment.
      - Sends `SendTaskSuccess` / `SendTaskFailure` callback to **AWS Step Functions** when a task token is present.
      - Appends immutable audit log entry and publishes notification event to SQS.
    - Monitor active relief operations and export audit reports to S3.
- [ ] **6.3 Routes, Container & Tests**
  - Endpoints under `/api/admin/*` (`/ngos/pending`, `/ngos/:ngoId/verify`, `/recommendations/pending`, `/recommendations/:requestId/approve`, `/recommendations/:requestId/reject`, `/operations/overview`, `/audit-logs`, `/reports/export`).
  - Write standalone `Dockerfile` and tests (`tests/adminAudit.test.js`) verifying strict `ADMIN` / authorized `NGO` RBAC and audit immutability.

---

### Step 7 — Notification Service (`backend/services/notification/`)
Implement the standalone asynchronous notification service via SQS and a persistent user notification inbox.

- [ ] **7.1 Standalone Setup, Repository & Idempotency**
  - Standalone `package.json`, root `.env` loader, DynamoDB / SQS SDK clients.
  - `repositories/notificationRepository.js` (`warmthos-notifications`: PK `recipientId`, SK `notificationId`).
  - `repositories/idempotencyRepository.js` (`warmthos-processed-events`: conditional put `attribute_not_exists(eventId)` so duplicate SQS deliveries are safely ignored).
- [ ] **7.2 SQS Consumer & In-app Dispatcher**
  - Poll `warmthos-notifications-queue` (with visibility timeout, retries, and DLQ dead-lettering after 3 failures).
  - Write in-app notification records for:
    - Request submitted / AI analysis completed
    - Request approved / rejected
    - Volunteer assignment created / delivery completed
    - NGO verification decision
    - Low-inventory / pending-request SLA alerts
- [ ] **7.3 API Endpoints, Container & Tests**
  - `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/preferences`.
  - Write standalone `Dockerfile` and tests (`tests/notification.test.js`) verifying idempotent event processing.

---

### Step 8 — Workflow Orchestration (`infra/step-functions/` & `infra/eventbridge/`)
Implement the multi-step relief workflow and scheduled checks across Step Functions, SQS, and EventBridge.

- [ ] **8.1 AWS Step Functions State Machine (`infra/step-functions/relief-workflow.asl.json`)**
  - Implement states with `Retry` and `Catch` blocks:
    1. `ValidateRequest` → Relief Core validation
    2. `AIAnalysis` → AI Agent Service (`/api/ai/analyze-request`)
    3. `CheckInventory` → Relief Core inventory & eligibility check
    4. `HumanApproval` → `.waitForTaskToken` paused until Admin / Audit Service submits human decision
    5. `AssignResources` → Relief Core atomic reservation + volunteer assignment
    6. `SendNotification` → SQS notification event
  - Add an SQS-to-StepFunctions trigger script/worker for LocalStack/local parity so `warmthos-ai-analysis-queue` starts workflow executions automatically.
- [ ] **8.2 Amazon EventBridge Scheduled Rules (`infra/eventbridge/rules.json`)**
  - Periodic pending-request SLA check.
  - Expired/unclaimed volunteer assignment escalation check.
  - Scheduled regional inventory low-stock check.

---

### Step 9 — Frontend Application (`frontend/` — React + Tailwind CSS + Amplify/Cognito)
Build the role-based WarmthOS web interface hosted on private S3 + CloudFront + AWS WAF (Amplify SDK for Cognito auth).

- [ ] **9.1 App Shell, Cognito Auth & API Client**
  - Configure `package.json` (`react`, `react-router-dom`, `@tanstack/react-query`, `axios`, `aws-amplify`, `lucide-react`, Tailwind CSS) and set `envDir: '..'` in `vite.config.js` so Vite reads `VITE_*` variables from the single root `.env`.
  - Implement `src/config/amplify.js` (Cognito auth integration with local dev auth fallback) and `src/config/api.js` (Axios client attaching Cognito JWT Bearer tokens).
  - Implement `AuthContext.jsx` and role-protected route guards (`CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`).
  - Build Auth pages: Login, Register, Email Verification (`Cognito` flow).
- [ ] **9.2 Role-Based Pages & Workflows**
  - **Citizen Pages**: Submit relief request form (assistance type, quantity, urgency, description, location picker, direct S3 photo upload via presigned URL), request status timeline tracker, notification center.
  - **NGO Pages**: NGO onboarding & S3 document upload, real-time inventory management (`BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`), incoming AI-recommended requests with explanation cards + Approve/Reject actions, volunteer roster view.
  - **Volunteer Pages**: Availability toggle (`AVAILABLE | BUSY | OFFLINE`), assigned delivery queue with pickup/dropoff locations & distance, delivery status updates + S3 proof-of-delivery photo upload.
  - **Admin / Audit Pages**: Pending NGO verification queue, human-in-the-loop review queue for AI recommendations & assignments, operational KPIs & regional deficits, searchable audit log table & S3 report export trigger.
- [ ] **9.3 Production Build & Container**
  - Verify `npm run build` produces clean static bundle; write `frontend/Dockerfile` (multi-stage Vite build + Nginx).

---

### Step 10 — Security, Observability & CI/CD (`infra/` & `.github/workflows/`)
Harden IAM, secrets, monitoring, and automated deployment to AWS ECR, ECS Fargate, and Amplify/CloudFront.

- [ ] **10.1 Security & Monitoring Definitions**
  - Write per-service least-privilege IAM task role policies (`infra/iam/`).
  - Define AWS Secrets Manager secret templates (`infra/secrets/`).
  - Define CloudWatch log groups, metric filters, and alarms (`infra/monitoring/` — DLQ > 0, ALB 5xx spikes, Step Functions failures) and verify X-Ray trace propagation across all services.
- [ ] **10.2 GitHub Actions CI/CD (`.github/workflows/`)**
  - `.github/workflows/deploy.yml`:
    - Run unit/integration tests independently for all 6 backend services and `frontend` build.
    - Build & push Docker images to **Amazon ECR** (`gateway`, `auth`, `relief-core`, `ai-agent`, `admin-audit`, `notification`).
    - Update **Amazon ECS Fargate** services behind the **ALB** and wait for stability.
    - Deploy `frontend/` via **AWS Amplify** / **CloudFront**.
  - `.github/workflows/deployment_docker.yml`:
    - Optional Docker Compose deployment workflow for staging/VPS environments.

---

### Step 11 — End-to-End Integration Testing & Verification
Validate the complete system flow end-to-end against `Readme.md` Section 6.

- [ ] **11.1 Automated E2E Test Script (`infra/scripts/e2e-test.mjs`)**
  - Verify full lifecycle:
    1. Citizen authenticates and submits relief request + S3 photo via API Gateway.
    2. Relief Core stores request in DynamoDB, caches/geocodes via Redis & Location Service, and publishes job to SQS.
    3. Step Functions triggers AI Agent (Python + Strands + Bedrock/mock) → produces classification, priority & NGO/volunteer recommendation.
    4. Relief Core validates business rules; Admin/NGO performs human approval via Admin/Audit Service.
    5. Relief Core atomically reserves inventory and assigns volunteer; volunteer uploads delivery proof to S3 and marks `DELIVERED`.
    6. Notification Service consumes SQS events and records in-app notifications; Audit Service logs every decision.
- [ ] **11.2 Final Checks**
  - Run all service unit/integration test suites (`npm test` / `pytest`), `frontend` build, `docker compose` smoke test, and confirm zero messages stuck in DLQs.
