# WarmthOS – AI-Powered Winter Relief Coordination Platform

## 1. Project Overview

WarmthOS is an AI-powered winter-relief coordination platform designed to connect citizens, NGOs, volunteers, and administrators.

The platform helps identify people in need, manage relief requests, coordinate available resources, and facilitate efficient distribution of winter essentials such as blankets, clothes, and food.

It uses AI agents to analyse requests, assess urgency, recommend resource allocation, and assist in coordinating relief operations.

### Key Features

- Citizen relief request submission.
- NGO registration and verification.
- Volunteer registration and task assignment.
- AI-powered request classification and prioritisation.
- Resource and inventory management.
- Location-based relief coordination.
- Real-time status updates and notifications.
- Administrative approval and audit tracking.

### Documentation

Full documentation lives in [`docs/`](./docs/README.md):

| Doc | Contents |
|---|---|
| [docs/architecture.md](./docs/architecture.md) | System architecture, layers, data flow, security, scalability, deployment |
| [docs/services.md](./docs/services.md) | All microservices, responsibilities, routes, data ownership |
| [docs/api.md](./docs/api.md) | HTTP API reference (gateway + downstream + internal) |
| [docs/ai-agent.md](./docs/ai-agent.md) | **Which LLM is used**, AI modes, tools, schemas, safety, fallbacks |
| [docs/workflow.md](./docs/workflow.md) | Step Functions, local runner, SQS triggers, scheduled checks, human approval |
| [docs/frontend.md](./docs/frontend.md) | React app, roles, pages, routing, auth, uploads |
| [docs/data-model.md](./docs/data-model.md) | DynamoDB tables + GSIs, S3 buckets, SQS, lifecycles |
| [docs/local-development.md](./docs/local-development.md) | Run locally, Docker, testing, E2E, troubleshooting |
| [docs/configuration.md](./docs/configuration.md) | Environment variables, local vs AWS, secrets |
| [docs/infrastructure.md](./docs/infrastructure.md) | LocalStack, Terraform, IAM, monitoring, secrets, CI/CD |
| [docs/aws-setup.md](./docs/aws-setup.md) | **Step-by-step AWS deployment runbook** (service + config per step) |
| [docs/testing.md](./docs/testing.md) | Test commands, coverage, E2E, verification log |
| [docs/remaining-work.md](./docs/remaining-work.md) | **What is remaining**, checklist audit, known gaps, bugs fixed |

**LLM:** currently `AI_MODE=mock` (no LLM called); when `AI_MODE=bedrock`,
**Amazon Bedrock Anthropic Claude 3.5 Sonnet** `anthropic.claude-3-5-sonnet-20240620-v1:0`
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
| Cache | Amazon ElastiCache (Redis) |
| Messaging | Amazon SQS |
| Workflow Orchestration | AWS Step Functions |
| Event Management | Amazon EventBridge |
| Authentication | Amazon Cognito |
| Load Balancing | Application Load Balancer |
| Frontend Hosting | AWS Amplify |
| CDN | Amazon CloudFront |
| Monitoring | Amazon CloudWatch, AWS X-Ray |

---

## 3. System Architecture

WarmthOS follows a microservices-based, event-driven architecture.

Each microservice is independently developed and containerised using Docker. The containers are deployed and managed through Amazon ECS Fargate.

### Architecture Layers

1. **Client Layer:** React frontend for citizens, NGOs, volunteers, and administrators.
2. **Frontend and Identity Layer:** Amplify, CloudFront, and Cognito.
3. **Traffic Management Layer:** Application Load Balancer.
4. **Application Layer:** Node.js and Python microservices running on ECS Fargate.
5. **AI and Workflow Layer:** Strands Agents, Bedrock, SQS, and Step Functions.
6. **Data Layer:** DynamoDB, S3, and Redis.
7. **Security and Monitoring Layer:** IAM, Secrets Manager, CloudWatch, and X-Ray.

### Architecture Flow

```text
                  USERS
                    |
                    v
              REACT FRONTEND
                    |
              AWS AMPLIFY
                    |
              CLOUDFRONT
                    |
              AMAZON COGNITO
                    |
                    v
          APPLICATION LOAD BALANCER
                    |
                    v
             ECS FARGATE CLUSTER
                    |
             API GATEWAY SERVICE
              (Node.js)
                    |
       +------------+------------+
       |            |            |
       v            v            v
  AUTH/PROFILE   RELIEF CORE   ADMIN/AUDIT
   (Node.js)     (Node.js)     (Node.js)
       |            |
       |            +----------------+
       |                             |
       v                             v
   DYNAMODB                    SQS QUEUE
                                   |
                                   v
                             STEP FUNCTIONS
                                   |
                                   v
                              AI AGENT
                              (Python)
                                   |
                                   v
                             AMAZON BEDROCK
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
                           NOTIFICATION SERVICE
                               (Node.js)
                                    |
                                    v
                              IN-APP INBOX
```

---

## 4. Backend Microservices

The backend is divided into six independent microservices.

### 4.1 API Gateway Service – Node.js

This is our custom-built backend entry point.

Responsibilities:

- Receives requests from the frontend through the ALB.
- Routes requests to the appropriate microservice.
- Handles request validation and common middleware.
- Coordinates communication between backend services.
- Provides a consistent API interface to the frontend.

Example:

```text
POST /api/relief/create
       |
       v
API Gateway Service
       |
       v
Relief Core Service
```

Note: This is our own Node.js microservice, not the managed AWS API Gateway service.

### 4.2 Authentication / Profile Service – Node.js

Responsible for user-related operations and profile management.

Responsibilities:

- User profile creation and management.
- Citizen and volunteer profiles.
- NGO registration and verification.
- Role and permission management.
- User preferences.

Amazon Cognito handles authentication, while this service handles application-specific profile and role information.

### 4.3 Relief Core Service – Node.js

This is the primary business-logic service.

Responsibilities:

- Create and manage relief requests.
- Manage available resources and inventory.
- Match requests with suitable NGOs.
- Coordinate volunteer assignments.
- Track request status.
- Validate AI recommendations.
- Manage relief distribution operations.

It interacts primarily with DynamoDB, S3, Redis, and the AI workflow.

### 4.4 AI Agent Service – Python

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

### 4.5 Notification Service – Node.js

Responsible for communicating updates to platform users.

Responsibilities:

- Relief request updates.
- Volunteer assignment notifications.
- NGO alerts.
- Approval and rejection notifications.
- Distribution status updates.

In-app notification records are stored for platform users.

### 4.6 Admin / Audit Service – Node.js

Responsible for administrative operations and audit management.

Responsibilities:

- NGO verification and approval.
- Review of relief requests.
- Human review of AI recommendations.
- Assignment approval and rejection.
- Monitoring relief operations.
- Maintaining audit records.

---

## 5. AWS Infrastructure

### 5.1 AWS Amplify

Hosts the React frontend.

- Frontend deployment.
- GitHub-based deployment workflow.
- Managed hosting.

### 5.2 Amazon CloudFront

Provides content delivery through AWS edge locations.

- Faster frontend loading.
- Static asset caching.
- HTTPS delivery.

Amplify Hosting already integrates with CloudFront.

### 5.3 Amazon Cognito

Handles authentication.

- User registration and login.
- Email verification.
- Password management.
- JWT token generation.
- User identity management.

The frontend uses the AWS Amplify SDK to communicate with Cognito.

### 5.4 Application Load Balancer

Acts as the entry point for backend traffic.

- Receives HTTPS requests.
- Routes traffic to the API Gateway microservice.
- Performs health checks.
- Distributes traffic across healthy ECS tasks.

### 5.5 Amazon ECS with Fargate

Runs our containerised backend microservices.

- Deploys Docker containers.
- Manages application tasks.
- Supports independent service scaling.
- Removes the need to manage EC2 servers.

### 5.6 Amazon ECR

Stores Docker images for our microservices.

Each service has its own container image.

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

### 5.9 Amazon ElastiCache – Redis

Used for caching and frequently accessed information.

- Frequently accessed inventory data.
- Request caching.
- Rate limiting.
- Short-lived coordination data.

### 5.10 Amazon SQS

Provides asynchronous communication between services.

- Background job processing.
- AI analysis requests.
- Reliable message delivery.
- Retry handling.
- Dead-letter queues.

### 5.11 AWS Step Functions

Coordinates multi-step workflows.

Example:

```text
New Relief Request
       |
       v
Validate Request
       |
       v
AI Analysis
       |
       v
Check Inventory
       |
       v
Human Approval
       |
       v
Assign Resources
       |
       v
Send Notification
```

### 5.12 Amazon EventBridge

Handles scheduled and event-driven operations.

Examples:

- Periodic pending-request checks.
- Expired assignment checks.
- Scheduled inventory checks.
- Triggering periodic workflows.

### 5.13 Amazon Bedrock

Provides access to foundation models for AI operations.

Used for:

- Request classification.
- Natural-language understanding.
- Summarisation.
- Prioritisation recommendations.
- Resource allocation planning.

### 5.14 Amazon Location Service

Provides location-related functionality.

- Geocoding.
- Maps.
- Geographic context.
- Route and distance calculations.

### 5.15 Security and Monitoring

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

The frontend sends the request to the Application Load Balancer.

The ALB forwards it to the API Gateway microservice running on ECS Fargate.

The API Gateway service routes it to Relief Core.

### Step 4: Request Storage

Relief Core validates the request.

- Structured information is stored in DynamoDB.
- Uploaded photographs are stored in S3.
- Frequently accessed information may be cached in Redis.

### Step 5: Asynchronous AI Processing

Relief Core publishes an AI analysis job to Amazon SQS.

Step Functions coordinates the workflow and invokes the Python AI Agent.

### Step 6: AI Analysis

The AI Agent uses Amazon Bedrock to:

- Understand the request.
- Classify the assistance required.
- Recommend urgency.
- Analyse available resources.
- Suggest suitable NGOs or volunteers.

### Step 7: Backend Validation

The AI recommendations are returned to the backend.

Relief Core checks:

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

The Notification Service records relevant in-app updates.

The citizen, NGO, and volunteer see their respective notifications.

---

## 7. Inter-Service Communication

WarmthOS uses two primary communication patterns.

### Synchronous Communication

Used when an immediate response is required.

Examples:

- Frontend to API Gateway service.
- API Gateway to Relief Core.
- Relief Core to Profile Service.

Technology: HTTP/REST APIs.

### Asynchronous Communication

Used for background operations that do not need to block the original request.

Examples:

- AI request analysis.
- Notification processing.
- Background workflow execution.

Technology:

- Amazon SQS.
- AWS Step Functions.
- Amazon EventBridge.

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

Each backend microservice is containerised independently.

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
Running Microservices
```

Frontend deployment:

```text
GitHub Repository
       |
       v
AWS Amplify
       |
       v
CloudFront
       |
       v
React Application
```

---

## 10. Scalability and Reliability

WarmthOS uses managed AWS infrastructure to support scaling.

- ECS services can scale independently.
- ALB distributes incoming backend traffic.
- SQS buffers background workloads.
- Step Functions manages workflow retries and failures.
- DynamoDB supports scalable operational storage.
- Redis reduces repeated database reads.
- S3 provides durable file storage.
- CloudWatch monitors system health.

---

## 11. Core Design Principles

1. **Microservices:** Separate business responsibilities into independently deployable services.
2. **Event-driven architecture:** Use asynchronous messaging for background processing.
3. **AI-assisted decisions:** AI recommends; backend rules validate.
4. **Human-in-the-loop:** Authorised users approve consequential actions.
5. **Scalability:** Use managed AWS infrastructure.
6. **Reliability:** Include retries, error handling, and workflow monitoring.
7. **Security:** Apply least-privilege permissions and role-based access.

---

## 12. Project Summary

WarmthOS combines microservices, AI agents, and AWS cloud infrastructure to improve winter-relief coordination.

The platform uses:

- React for the frontend.
- Node.js for core backend services.
- Python and Strands Agents for AI orchestration.
- Amazon Bedrock for foundation-model inference.
- ECS Fargate for containerised deployment.
- DynamoDB and S3 for data storage.
- SQS and Step Functions for reliable workflows.
- Cognito for authentication.
- In-app notifications.

**The main objective is to build a reliable, scalable, and intelligent relief coordination platform where AI assists decision-making while backend validation and human approval maintain control over real-world actions.**