# WarmthOS – AI-Powered Winter Relief Coordination Platform

## 1. Project Overview

WarmthOS is an AI-powered winter-relief coordination platform designed to connect citizens, NGOs, volunteers, and administrators.

The platform helps identify people in need, manage relief requests, coordinate available resources, and facilitate efficient distribution of winter essentials such as blankets, clothes, and food.

It uses AI agents to analyse requests, assess urgency, recommend resource allocation, and assist in coordinating relief operations.

### Current Runtime

The current implementation uses four local containers: `frontend`, `api`,
`ai-agent`, and `localstack` (DynamoDB, S3, Secrets Manager). The unified
`backend/api` contains auth, relief, admin/audit, and notifications;
`backend/ai-agent` remains a separate Python service. Redis, SQS/SNS,
Step Functions, EventBridge, and the old gateway/workflow-runner services are
no longer part of the running stack.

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

**LLM:** currently `AI_MODE=mock` (no LLM called); when `AI_MODE=bedrock`,
**Amazon Bedrock Amazon Nova 2 Lite** `global.amazon.nova-2-lite-v1:0`
(`BEDROCK_MODEL_ID`, region `AWS_REGION`; Strands Agents SDK; read-only
tools; human approval + backend re-validation). See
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

WarmthOS currently follows a small service architecture: one React frontend,
one unified Node API, one Python AI agent, and LocalStack for local AWS
services. External AWS deployments can place the same containers behind an
Application Load Balancer.

### Architecture Layers

1. **Client Layer:** React frontend for citizens, NGOs, volunteers, and administrators.
2. **Frontend and Identity Layer:** S3 + CloudFront, and Cognito.
3. **Traffic Management Layer:** Application Load Balancer.
4. **Application Layer:** unified Node API and Python AI agent.
5. **AI Layer:** Strands Agents and Bedrock (mock locally).
6. **Data Layer:** DynamoDB, S3, and Secrets Manager.
7. **Security and Monitoring Layer:** IAM, Secrets Manager, CloudWatch, and X-Ray.

### Architecture Flow

```text
                  USERS
                    |
                    v
              REACT FRONTEND
                    |
       ALB (AWS) / nginx (local)
                    |
                    v
           UNIFIED API (Node.js, :3000)
           - auth/profile + relief + admin/audit + notifications modules
           - identity verification, validation, rate limiting
                    |
       +------------+-------------------+
       |                                |
       v                                v
  DYNAMODB / S3 /              AI AGENT (Python, :3003)
  SECRETS MANAGER /                    |
  AMAZON LOCATION                      v
                           AMAZON BEDROCK (AWS) /
                           DETERMINISTIC MOCK (local)
                                   |
                                   v
                         AI RECOMMENDATIONS
                                   |
                                   v
                          BACKEND VALIDATION
                                   |
                                   v
                           HUMAN APPROVAL
                                   |
                                   v
                         RELIEF ASSIGNMENT
                                   |
                                   v
                    IN-PROCESS NOTIFICATION ROUTING
                                   |
                                   v
                              IN-APP INBOX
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
- Uploaded by the GitHub Actions deployment workflow.
- Served through CloudFront using Origin Access Control.

### 5.2 Amazon CloudFront

Provides content delivery through AWS edge locations.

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

- Receives HTTP traffic from CloudFront (HTTPS terminates at CloudFront).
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

The frontend sends the request to the Application Load Balancer in AWS or to
nginx locally.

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

The AI Agent uses Amazon Bedrock (or the deterministic mock locally) to:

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
- S3 access is restricted.
- Backend validation prevents unauthorised assignments.
- Administrative actions are recorded for auditing.

---

## 9. Deployment Architecture

The unified API and AI agent are containerised independently.

Deployment flow:

```text
GitHub Repository
       |
       v
Docker Build
       |
       v
Amazon ECR
       |
       v
Amazon ECS Fargate
       |
       v
Running API + AI Agent
```

Frontend deployment:

```text
GitHub Repository
       |
       v
Vite Production Build
       |
       v
Amazon S3 Frontend Bucket
       |
       v
Amazon CloudFront (HTTPS)
       |
       v
React Application + /api/* -> ALB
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