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
| [infrastructure.md](./infrastructure.md) | LocalStack bootstrap, Terraform, IAM, monitoring, secrets templates, CI/CD |
| [aws-setup.md](./aws-setup.md) | Terraform + GitHub Actions AWS deployment runbook |
| [testing.md](./testing.md) | Unit tests, E2E scripts, what is verified, how to run |
| [remaining-work.md](./remaining-work.md) | Historical audit: what was implemented, gaps, bugs fixed |

## One-paragraph summary

The current runtime contains four local containers: a React frontend, a
unified Node API (`backend/api`), a separate Python AI agent
(`backend/ai-agent`), and LocalStack for DynamoDB, S3, and Secrets
Manager. The unified API owns auth, relief requests, inventory, matching,
assignments, admin approval, audit logs, reports, and in-app notifications.
AI analysis and notifications are dispatched asynchronously in-process; Redis,
SQS/SNS, Step Functions, EventBridge, and the former gateway/workflow-runner
services are no longer part of the running stack. The LLM is Amazon Bedrock
(Amazon Nova 2 Lite, `global.amazon.nova-2-lite-v1:0`)
when `AI_MODE=bedrock`; the current local checkout runs `AI_MODE=mock`, in which
**no LLM is called** and a deterministic grounded mock produces recommendations.
See [ai-agent.md](./ai-agent.md).
