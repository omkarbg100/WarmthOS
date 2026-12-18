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
| [services.md](./services.md) | Every microservice: responsibilities, ports, routes, data ownership, configuration |
| [api.md](./api.md) | HTTP API reference (gateway + downstream + internal endpoints, schemas, error model) |
| [ai-agent.md](./ai-agent.md) | **Which LLM is used**, AI modes, prompts, tools, output schemas, safety, fallbacks, costs |
| [workflow.md](./workflow.md) | Step Functions workflow, local workflow-runner, SQS triggers, EventBridge scheduled checks, human-in-the-loop |
| [frontend.md](./frontend.md) | React app, roles, pages, routing, auth, uploads, build |
| [data-model.md](./data-model.md) | DynamoDB tables + GSIs, S3 buckets, SQS topology, request/assignment lifecycles, inventory invariants |
| [local-development.md](./local-development.md) | Run locally, Docker Compose, non-Docker, testing, E2E, troubleshooting |
| [configuration.md](./configuration.md) | Environment variables reference, local vs AWS modes, secrets |
| [infrastructure.md](./infrastructure.md) | LocalStack bootstrap, Terraform, IAM, monitoring, secrets templates, CI/CD |
| [aws-setup.md](./aws-setup.md) | **AWS Console-only, from-zero deployment runbook** (no Terraform) — click-by-click for each AWS service |
| [testing.md](./testing.md) | Unit tests, E2E scripts, what is verified, known checks, how to run |
| [remaining-work.md](./remaining-work.md) | What is implemented, what is remaining, gaps, bugs fixed, roadmap |

## One-paragraph summary

Six standalone backend microservices (Gateway, Auth, Relief Core, AI Agent,
Admin/Audit, Notification) plus a Workflow Runner (local poller or AWS
SQS→Step Functions bridge) sit behind a React frontend. Relief Core owns relief requests, inventory, matching validation,
assignments, and audit-triggered events; Auth owns users, roles, NGO + volunteer
profiles; Admin/Audit owns NGO verification, AI recommendation review,
approval/rejection, audit logs, reports, Step Functions callbacks; Notification
owns in-app delivery with idempotency; AI Agent produces structured,
grounded recommendations. Workflow orchestration uses AWS Step Functions in
`APP_ENV=aws`; locally an in-process Workflow Runner consumes SQS. The LLM is
Amazon Bedrock (Anthropic Claude 3.5 Sonnet, `anthropic.claude-3-5-sonnet-20240620-v1:0`)
when `AI_MODE=bedrock`; the current local checkout runs `AI_MODE=mock`, in which
**no LLM is called** and a deterministic grounded mock produces recommendations.
See [ai-agent.md](./ai-agent.md).
