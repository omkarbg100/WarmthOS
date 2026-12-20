# WarmthOS Documentation

WarmthOS is an AI-powered winter-relief coordination platform. It connects citizens,
NGOs, volunteers, and administrators; uses AI agents to classify requests, assess
urgency, and recommend resource allocation; validates every AI recommendation
against deterministic backend rules; and keeps consequential actions behind
human approval.

This folder contains all project documentation. The original short project
overview remains in [`../Readme.md`](../Readme.md); the original step-by-step
build plan remains in [`../execute.md`](../execute.md); an architecture diagram
source file lives at [`../WarmthOS_AWS_Architecture (2).drawio`](../WarmthOS_AWS_Architecture%20(2).drawio).

## Current deployed environment

- **Live app:** https://<cloudfront-domain> (API: `https://<cloudfront-domain>/api`) in `ap-south-1`.
- **Edge and frontend:** CloudFront distribution with AWS WAF, serving a private S3 bucket via Origin Access Control.
- **Backend:** ALB forwarding to ECS Fargate services `warmthos-api` and `warmthos-ai-agent` (1/1 healthy tasks each). ALB ingress allows only CloudFront's origin-facing prefix list on TCP 80, and internal calls use Cloud Map private DNS (`api.warmthos-aws.local:3000`, `ai-agent.warmthos-aws.local:3003`).
- **Data and identity:** Cognito, DynamoDB, S3, Amazon Location, Secrets Manager, ECR, and CloudWatch.
- **Seeded demo data:** 12 verified NGOs, 19 volunteer profiles, 39 inventory rows, and 7 relief requests across Delhi, Noida, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Pune, and Jaipur.
- **Demo accounts:** `demo.citizen@example.com`, `demo.ngo@example.com`, `demo.volunteer@example.com`, and `demo.admin@example.com` with the demo passwords in `.env.example`.
- **Operational notes:** deployed tasks run `AI_MODE=bedrock`; live stored recommendations contain model-generated output from `global.amazon.nova-2-lite-v1:0`, with `mock-fallback` only on Bedrock errors or throttling. The CloudFront Free flat-rate plan is not subscribed (pay-as-you-go). Releases deploy through `.github/workflows/deploy.yml`; Terraform apply is run separately.

See [aws-setup.md](./aws-setup.md) for the deployment runbook and
[infrastructure.md](./infrastructure.md) for the current resource inventory.

## Contents

| Document | What it covers |
|---|---|
| [architecture.md](./architecture.md) | System overview, layers, components, data flow, communication patterns, security, scalability, deployment |
| [services.md](./services.md) | Current services plus historical per-service details |
| [api.md](./api.md) | Unified API routes, internal endpoints, schemas, and error model |
| [ai-agent.md](./ai-agent.md) | **Which LLM is used**, AI modes, prompts, tools, output schemas, safety, fallbacks, costs |
| [workflow.md](./workflow.md) | Current in-process flow plus historical queue/workflow notes |
| [frontend.md](./frontend.md) | React app, roles, pages, routing, auth, uploads, build |
| [data-model.md](./data-model.md) | DynamoDB tables + GSIs, S3 keys, request/assignment lifecycles, inventory invariants |
| [local-development.md](./local-development.md) | Run locally, Docker Compose, testing, E2E, troubleshooting |
| [configuration.md](./configuration.md) | Environment variables reference, local vs AWS modes, secrets |
| [infrastructure.md](./infrastructure.md) | LocalStack bootstrap, Terraform, IAM, monitoring, secrets templates, deployed resources, CI/CD |
| [aws-setup.md](./aws-setup.md) | **AWS deployment runbook**, current live environment, demo accounts, verification, troubleshooting |
| [testing.md](./testing.md) | Unit tests, E2E scripts, what is verified, how to run |
| [remaining-work.md](./remaining-work.md) | Historical audit: what was implemented, gaps, bugs fixed |

## One-paragraph summary

Locally the runtime contains four containers: a React frontend, a unified Node
API (`backend/api`), a separate Python AI agent (`backend/ai-agent`), and
LocalStack for DynamoDB, S3, and Secrets Manager. The deployed AWS environment
uses S3/CloudFront/WAF, an ALB, ECS Fargate, Cognito, DynamoDB, S3, Amazon
Location, Secrets Manager, ECR, and CloudWatch instead. The unified API owns
auth, relief requests, inventory, matching, assignments, admin
approval/auto-assignment, audit logs, reports, and in-app notifications. AI
analysis and notifications are dispatched asynchronously in-process; Redis,
SQS/SNS, Step Functions, EventBridge, and the former gateway/workflow-runner
services are no longer part of the running stack. The configured LLM is Amazon
Bedrock (Amazon Nova 2 Lite, `global.amazon.nova-2-lite-v1:0`) when
`AI_MODE=bedrock`; local development runs `AI_MODE=mock`. In AWS, stored
recommendations confirm Bedrock model inference, and the agent falls back to
deterministic grounded output only when Bedrock errors or throttles. See
[ai-agent.md](./ai-agent.md).
