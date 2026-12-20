# WarmthOS – AI-Powered Winter Relief Coordination Platform

## 1. Project Overview

WarmthOS is an AI-powered winter-relief coordination platform designed to connect citizens, NGOs, volunteers, and administrators.

The platform helps identify people in need, manage relief requests, coordinate available resources, and facilitate efficient distribution of winter essentials such as blankets, clothes, and food.

It uses AI agents to analyse requests, assess urgency, recommend resource allocation, and assist in coordinating relief operations.

### Current Runtime

The local implementation uses four containers: `frontend`, `api`, `ai-agent`,
and `localstack` (DynamoDB, S3, Secrets Manager). The unified `backend/api`
contains auth, relief, admin/audit, and notifications; `backend/ai-agent`
remains a separate Python service. Redis, SQS/SNS, Step Functions,
EventBridge, and the old gateway/workflow-runner services are no longer part
of the running stack.

The AWS deployment uses managed services instead of LocalStack and runs the
same API and AI-agent containers on ECS Fargate.

### Deployed AWS Environment

WarmthOS is live at **https://<cloudfront-domain>** with the API at
`https://<cloudfront-domain>/api` in **ap-south-1**.

- Private S3 frontend bucket served through CloudFront with AWS WAF and Origin
  Access Control.
- `warmthos-api` and `warmthos-ai-agent` on ECS Fargate behind an Application
  Load Balancer (one healthy task per service). The ALB accepts TCP 80 only
  from CloudFront's origin-facing prefix list, and service-to-service calls
  use Cloud Map private DNS in `warmthos-aws.local`.
- Cognito authentication, DynamoDB tables, S3 storage, Amazon Location,
  Secrets Manager, ECR, and CloudWatch.
- Seeded demo data: 12 verified NGOs, 19 volunteer profiles, and inventory
  across Delhi, Noida, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Pune,
  and Jaipur.
- Demo accounts: `demo.citizen@example.com`, `demo.ngo@example.com`,
  `demo.volunteer@example.com`, and `demo.admin@example.com`; passwords are the
  demo values in `.env.example`.

Known deployment notes: the CloudFront Free flat-rate plan is not subscribed
(pay-as-you-go). Deployed tasks run `AI_MODE=bedrock`, and live stored
recommendations contain output from `global.amazon.nova-2-lite-v1:0`; Bedrock
errors or throttling fall back to deterministic grounded output. Releases are
deployed by `.github/workflows/deploy.yml` on pushes to `main` or manual
dispatch; Terraform apply is run separately.

### Key Features

- Citizen relief request submission.
- NGO registration and verification.
- Volunteer registration and task assignment.
- AI-powered request classification and prioritisation.
- Resource and inventory management.
- Protected Blanket Run live board for verified NGOs, volunteers, and admins
  (open-for-claim bundles, safe stock/demand signals, atomic volunteer claims,
  at-risk pickup suggestions), with static history at `/past-drives`.
- Location-based relief coordination.
- Real-time status updates and notifications.
- Administrative approval and audit tracking.

### Documentation

Full documentation lives in [`docs/`](./docs/README.md):

| Doc | Contents |
|---|---|
| [docs/architecture.md](./docs/architecture.md) | System architecture, layers, data flow, security, scalability, deployment |
| [docs/services.md](./docs/services.md) | All microservices, responsibilities, routes, data ownership |
| [docs/api.md](./docs/api.md) | Unified API routes, internal endpoints, auth and errors |
| [docs/ai-agent.md](./docs/ai-agent.md) | **Which LLM is used**, AI modes, tools, schemas, safety, fallbacks |
| [docs/workflow.md](./docs/workflow.md) | Current in-process flow plus historical queue/workflow notes |
| [docs/frontend.md](./docs/frontend.md) | React app, roles, pages, routing, auth, uploads |
| [docs/data-model.md](./docs/data-model.md) | DynamoDB tables + GSIs, S3 keys, request/assignment lifecycles |
| [docs/local-development.md](./docs/local-development.md) | Run locally, Docker, testing, E2E, troubleshooting |
| [docs/configuration.md](./docs/configuration.md) | Environment variables, local vs AWS, secrets |
| [docs/infrastructure.md](./docs/infrastructure.md) | LocalStack, Terraform, IAM, monitoring, secrets, CI/CD |
| [docs/aws-setup.md](./docs/aws-setup.md) | **Step-by-step AWS deployment runbook** (service + config per step) |
| [docs/testing.md](./docs/testing.md) | Test commands, coverage, E2E, verification log |
| [docs/remaining-work.md](./docs/remaining-work.md) | **What is remaining**, checklist audit, known gaps, bugs fixed |

**LLM:** local development defaults to `AI_MODE=mock` (no LLM call). The
deployed ECS tasks set `AI_MODE=bedrock` with **Amazon Bedrock Amazon Nova 2
Lite** `global.amazon.nova-2-lite-v1:0` (`BEDROCK_MODEL_ID`, region
`AWS_REGION`; Strands Agents SDK; read-only tools; human approval + backend
re-validation). Stored live recommendations show model outputs from that
inference profile; if a Bedrock call fails or is throttled, the agent returns
the grounded deterministic fallback (`model="mock-fallback"`). See
[docs/ai-agent.md](./docs/ai-agent.md).

---

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React.js |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| AI Services | Python, Strands Agents SDK |
| AI Models | Amazon Bedrock |
| Containers | Docker |
| Container Orchestration | Amazon ECS with Fargate |
| Container Registry | Amazon ECR |
| Database | Amazon DynamoDB |
| Object Storage | Amazon S3 |
| Cache | In-process TTL cache |
| Messaging | In-process events |
| Workflow Orchestration | In-process AI dispatch |
| Event Management | In-process notification routing |
| Authentication | Amazon Cognito |
| Load Balancing | Application Load Balancer |
| Frontend Hosting | Amazon S3 |
| CDN | Amazon CloudFront |
| Monitoring | Amazon CloudWatch, AWS X-Ray |

---

## 3. System Architecture

WarmthOS follows a small service architecture: one React frontend, one
unified Node API, and one Python AI agent. Local development uses LocalStack
for AWS services; the deployed AWS environment uses managed services, with the
frontend on S3/CloudFront and the API/AI agent on ECS Fargate behind an
Application Load Balancer.

### Architecture Layers

1. **Client Layer:** React frontend for citizens, NGOs, volunteers, and administrators.
2. **Frontend and Identity Layer:** S3 + CloudFront, and Cognito.
3. **Traffic Management Layer:** Application Load Balancer.
4. **Application Layer:** unified Node API and Python AI agent.
5. **AI Layer:** Strands Agents and Bedrock (mock locally; Nova 2 Lite in AWS with grounded fallback on failure).
6. **Data Layer:** DynamoDB, S3, and Secrets Manager.
7. **Security and Monitoring Layer:** IAM, Secrets Manager, CloudWatch, and X-Ray.

### Architecture Flow

```text
USERS
  │ HTTPS
  ▼
CLOUDFRONT + AWS WAF
  ├── /* ──────► private S3 frontend (OAC)
  └── /api/* ──► ALB (HTTP 80, CloudFront prefix-list ingress only)
                    ├── default /api/* ──► UNIFIED API (:3000)
                    └── /api/ai/* ──────► AI AGENT (:3003)

UNIFIED API (:3000)
  ├── DynamoDB · S3 · Secrets Manager · Amazon Location
  ├── in-process AI dispatch ──► AI AGENT via Cloud Map (ai-agent.warmthos-aws.local:3003)
  │       └── Bedrock Nova 2 Lite (global.amazon.nova-2-lite-v1:0; fallback on failure)
  │           / deterministic mock (local)
  ├── in-process notifications ──► in-app inbox
  └── AI recommendations
          ▼
      backend validation
          ▼
      human approval
          ▼
      relief assignment
          ▼
      in-process notification routing
          ▼
      in-app inbox
```

---

## 4. Backend Services

The backend has two deployable services: the unified API and the AI agent.

### 4.1 Unified API Service – Node.js

`backend/api` is the single backend entry point.

Responsibilities:

- User registration, login, profiles, and role/permission checks.
- Relief request creation, validation, media uploads, and status tracking.
- Inventory, matching validation, approvals, assignments, and delivery.
- Admin verification, operations overview, reports, and immutable audit.
- In-app notification storage, preferences, and event routing.
- In-process AI analysis dispatch to the AI agent.
- Amazon Cognito JWT verification in AWS; local HS256 JWT locally.

It uses DynamoDB, S3, Secrets Manager, and Amazon Location, with an
in-process TTL cache instead of Redis.

### 4.2 AI Agent Service – Python

This service contains the AI intelligence of WarmthOS.

It uses the Strands Agents SDK to build and coordinate AI agents, with Amazon Bedrock providing foundation-model inference.

Responsibilities:

- Understand incoming relief requests.
- Classify assistance requirements.
- Analyse urgency and recommend priority.
- Retrieve relevant inventory and location context through approved tools.
- Recommend suitable NGOs and volunteers.
- Generate explanations for recommendations.

The AI agent provides recommendations. Backend business rules and authorised humans control actual consequential actions.

---

## 5. AWS Infrastructure

### 5.1 Amazon S3 (Frontend)

Hosts the React frontend build output (`frontend/dist`).

- Private frontend bucket with public access blocked.
- Uploaded by the GitHub Actions deployment workflow (or a manual
  `aws s3 sync`); the resume object previously preserved in the bucket has
  been removed, so `--delete` manages only frontend assets.
- Served through CloudFront using Origin Access Control.

### 5.2 Amazon CloudFront

Provides content delivery through AWS edge locations.

- Live entry point: `https://<cloudfront-domain>`.
- AWS WAF web ACL attached to the distribution.
- Faster frontend loading.
- Static asset caching.
- Default HTTPS delivery without a custom domain.
- Routes `/api/*` requests to the ALB with caching disabled.
- SPA fallback for client-side routes.

### 5.3 Amazon Cognito

Handles authentication.

- User registration and login.
- Email verification.
- Password management.
- JWT token generation.
- User identity management.

The frontend uses the AWS Amplify SDK to communicate with Cognito.

### 5.4 Application Load Balancer

Acts as the entry point for backend traffic from CloudFront.

- Internet-facing ALB in the public subnets whose security group allows TCP 80
  only from CloudFront's origin-facing managed prefix list; ECS tasks remain
  in private subnets.
- Receives HTTP traffic from CloudFront (HTTPS terminates at CloudFront); the
  ALB DNS name is not a public entry point.
- ECS services register in Cloud Map private DNS
  (`api.warmthos-aws.local`, `ai-agent.warmthos-aws.local`) for internal calls.
- Routes `/api/*` traffic to the unified API service.
- Routes `/api/ai/*` traffic to the AI agent.
- Performs health checks.
- Distributes traffic across healthy ECS tasks.

### 5.5 Amazon ECS with Fargate

Runs the unified API and AI agent containers.

- Deploys Docker containers.
- Manages application tasks.
- Supports independent service scaling.
- Removes the need to manage EC2 servers.

### 5.6 Amazon ECR

Stores Docker images for the deployable backend services.

The current images are `warmthos-api` and `warmthos-ai-agent`.

### 5.7 Amazon DynamoDB

Stores structured operational data.

Examples:

- User and profile records.
- Relief requests.
- Inventory.
- NGO records.
- Volunteer assignments.
- Workflow status.

### 5.8 Amazon S3

Stores files and unstructured content.

Examples:

- User-uploaded photographs.
- NGO verification documents.
- Relief distribution evidence.
- Reports and exports.

### 5.9 Removed Components

The current stack does not include ElastiCache/Redis, SQS/SNS, Step Functions, or
EventBridge. AI analysis and notifications are dispatched in-process by the
unified API. LocalStack provides only DynamoDB, S3, and Secrets Manager; the
internal scheduled-check endpoints remain available but are not wired to
EventBridge.

### 5.10 Amazon Bedrock

Provides access to foundation models for AI operations.

Used for:

- Request classification.
- Natural-language understanding.
- Summarisation.
- Prioritisation recommendations.
- Resource allocation planning.

Deployed tasks use `AI_MODE=bedrock`; live stored recommendations contain
model-generated output from `global.amazon.nova-2-lite-v1:0`. If Bedrock
throttles or errors, the AI agent returns its grounded deterministic fallback.

### 5.11 Amazon Location Service

Provides location-related functionality.

- Geocoding.
- Maps.
- Geographic context.
- Route and distance calculations.

### 5.12 Security and Monitoring

| AWS Service | Responsibility |
|---|---|
| IAM | Service permissions and access control |
| Secrets Manager | Secure credential storage |
| CloudWatch | Application logs, metrics, and alarms |
| X-Ray | Distributed request tracing |

---

## 6. Complete Data Flow

Consider a citizen submitting a request for a winter blanket.

### Step 1: User Authentication

The citizen opens the React application.

Amazon Cognito authenticates the user and issues JWT tokens.

### Step 2: Request Submission

The citizen submits a relief request containing:

- Name and contact information.
- Location.
- Type of assistance required.
- Description of the situation.
- Supporting photographs, if available.

### Step 3: API Routing

The frontend sends `/api/*` requests to CloudFront, which forwards them to the
Application Load Balancer; locally the request goes through nginx.

The ALB/nginx forwards `/api/*` to the unified API service.

### Step 4: Request Storage

The unified API validates the request.

- Structured information is stored in DynamoDB.
- Uploaded photographs are stored in S3 using presigned URLs.
- Frequently accessed inventory summaries use an in-process TTL cache.

### Step 5: In-Process AI Processing

The unified API dispatches the analysis to the Python AI Agent directly and
continues with other work; no queue or Step Functions execution is involved.

### Step 6: AI Analysis

The AI Agent uses Amazon Bedrock (`global.amazon.nova-2-lite-v1:0`) in AWS or
the deterministic mock locally, with grounded fallback on Bedrock failure, to:

- Understand the request.
- Classify the assistance required.
- Recommend urgency.
- Analyse available resources.
- Suggest suitable NGOs or volunteers.

### Step 7: Backend Validation

The AI recommendations are returned to the unified API.

The relief module checks:

- Inventory availability.
- NGO eligibility.
- Volunteer availability.
- Business rules.
- Request status.

An authorised administrator or NGO approves consequential assignments.

### Step 8: Resource Assignment

After approval:

- The assignment is stored in DynamoDB.
- Request status is updated.
- Relevant NGO and volunteer records are updated.

### Step 9: Notifications

The notifications module records relevant in-app updates in-process.

The citizen, NGO, and volunteer see their respective notifications.

---

## 7. Inter-Service Communication

WarmthOS uses two primary communication patterns.

### Synchronous Communication

Used when an immediate response is required.

Examples:

- Frontend to unified API.
- Unified API to AI Agent (HTTP).
- Unified API to DynamoDB, S3, and Amazon Location.

Technology: HTTP/REST APIs and AWS SDK calls.

### In-Process Events

Used for background work inside the unified API.

Examples:

- AI request analysis dispatch.
- Notification creation and preference filtering.
- Idempotent handling of duplicate events.

Technology: in-process event dispatch with DynamoDB persistence. There is no
SQS, SNS, Step Functions, or EventBridge dependency in the current stack.

---

## 8. Security Architecture

Security is implemented at multiple levels.

- Cognito handles user authentication.
- JWT validation protects backend endpoints.
- Application roles control application-level permissions.
- IAM task roles provide service-specific AWS permissions.
- Secrets Manager stores sensitive credentials.
- AWS WAF filters traffic at CloudFront.
- S3 access is restricted; the frontend is private behind OAC.
- Backend validation prevents unauthorised assignments.
- Administrative actions are recorded for auditing.

---

## 9. Deployment Architecture

The unified API and AI agent are containerised independently. Releases are
built, pushed to ECR, rolled out to ECS, and deployed to S3/CloudFront by the
GitHub Actions workflow `.github/workflows/deploy.yml`; Terraform apply is
still run separately.

Backend deployment flow:

```text
Source / GitHub
       |
       v
Docker Build
       |
       v
Amazon ECR
       |
       v
Amazon ECS Fargate (warmthos-api, warmthos-ai-agent)
       |
       v
Running API + AI Agent
```

Frontend deployment flow:

```text
Source / GitHub
       |
       v
Vite Production Build
       |
       v
Private Amazon S3 Frontend Bucket
       |
       v
CloudFront + AWS WAF (HTTPS)
       |
       +--> React SPA (SPA fallback)
       |
       +--> /api/* --> ALB --> ECS API / AI Agent
```

---

## 10. Scalability and Reliability

WarmthOS uses managed AWS infrastructure to support scaling.

- The API and AI agent ECS services can scale independently.
- ALB distributes incoming backend traffic.
- DynamoDB supports scalable operational storage.
- An in-process TTL cache reduces repeated database reads.
- In-process event dispatch avoids extra queue infrastructure.
- S3 provides durable file storage.
- CloudWatch monitors system health.

---

## 11. Core Design Principles

1. **Small service footprint:** One unified API plus a separate AI agent.
2. **In-process async work:** Notifications and AI dispatch avoid queue overhead.
3. **AI-assisted decisions:** AI recommends; backend rules validate.
4. **Human-in-the-loop:** Authorised users approve consequential actions.
5. **Scalability:** Use managed AWS infrastructure.
6. **Reliability:** Include validation, retries, error handling, and audit logging.
7. **Security:** Apply least-privilege permissions and role-based access.

---

## 12. Project Summary

WarmthOS combines a unified API, an AI agent, and AWS cloud infrastructure to improve winter-relief coordination.

The platform uses:

- React for the frontend.
- Node.js for the unified API service.
- Python and Strands Agents for AI orchestration.
- Amazon Bedrock for foundation-model inference.
- ECS Fargate for containerised deployment.
- DynamoDB and S3 for data storage.
- In-process events for AI dispatch and notifications.
- Cognito for authentication.
- In-app notifications.

**The main objective is to build a reliable, scalable, and intelligent relief coordination platform where AI assists decision-making while backend validation and human approval maintain control over real-world actions.**