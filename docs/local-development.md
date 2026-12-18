# Local Development

## Prerequisites
- **Node.js 20+** (repo CI uses Node 20; local checks with Node 24 work;
  AWS SDK warns Node >=22 recommended); `npm`.
- **Python 3.11**; `pip`; `pytest`. AI Agent Docker image uses
  `python:3.11-slim`; repo has `backend/services/ai-agent/.venv` for local
  dev. Install `-r requirements.txt` (+ `requirements-aws.txt` for AWS
  extras); `strands-agents`, `boto3`, `fastapi`, `uvicorn`.
- **Docker + Docker Compose**; LocalStack image `localstack/localstack:3.8`;
  Redis `redis:7-alpine`. No LocalStack CLI needed (use
  `docker exec … awslocal`); AWS CLI optional.
- For `APP_ENV=aws`: AWS account + credentials; Bedrock Claude 3.5 Sonnet
  model access; real DynamoDB/S3/SQS/SNS/Cognito/Step Functions/EventBridge;
  `REDIS_URL`; optional Amazon Location.

## Environment
```bash
cp .env.example .env          # local
# cp .env.aws.example .env    # AWS mode (fill real values; see infra/terraform)
```
Single root `.env`. `APP_ENV=local`. `AI_MODE=mock`. `VITE_*`. **Do not
commit real secrets.** **Caveat:** a local `.env` with development
placeholders is currently tracked in repository history; don't add real
keys. `.gitignore` lists `.env`, but tracked files remain tracked.

## Run full stack with Docker Compose (recommended)
```bash
docker compose up -d --build
```
- **Frontend:** http://localhost:5173
- **Gateway API:** http://localhost:3000/api
- **Health:** http://localhost:3000/health →
  http://localhost:3000/api/health/services
- **Services:** Auth `:3001`, Relief `:3002`, AI `:3003`, Admin `:3004`,
  Notification `:3005`, Workflow Runner `:3006`, LocalStack `:4566`,
  Redis `:6379`.
- **Logs:** `docker compose logs -f gateway relief-core ai-agent
  workflow-runner notification`; `docker compose ps`; `docker compose
  restart <svc>`; `docker compose up -d --build <svc>`.
- **Reset data:** `docker compose down -v` (removes LocalStack + Redis
  volumes; then `up -d --build` re-runs `infra/localstack/init-aws.sh`).
- **Stop:** `docker compose down`.

## Run services individually (no Docker apps; LocalStack + Redis separately)
Start LocalStack + Redis (or `docker compose up localstack redis`) +
`infra/localstack/init-aws.sh`. Export `AWS_*`, `AWS_ENDPOINT_URL=
http://localhost:4566`, service URLs `http://localhost:300x`. Then per
service `npm ci && npm start` (Node) or `uvicorn app.main:app --port
3003` (AI). Frontend `cd frontend && npm ci && npm run dev` (Vite :5173;
`VITE_API_BASE_URL=http://localhost:3000/api`, `VITE_AUTH_MODE=local`).
Env loading: root `.env` per service; Docker Compose injects.

## AWS mode with Docker Compose
```bash
cp .env.aws.example .env    # fill real values (APP_ENV=aws, AI_MODE=bedrock, …)
docker compose -f docker-compose.yml -f docker-compose.aws.yml up -d --build
```
LocalStack + local Redis disabled; `REDIS_URL` external. `AWS_ENDPOINT_URL`
unset; real AWS credentials/roles. Workflow Runner runs in
`WORKFLOW_TRIGGER_MODE=stepfunctions` as the SQS→Step Functions bridge (see
[workflow.md](./workflow.md)). For **real AWS** deployment, follow the
AWS-Console-only steps in [aws-setup.md](./aws-setup.md) (no Terraform
required); the Terraform baseline (`infra/terraform/`) and
`.github/workflows/deploy.yml` are optional alternatives.
Optional VPS `.github/workflows/deployment_docker.yml`.

## First-time smoke test
```bash
docker compose up -d --build
curl http://localhost:3000/api/health/services
node infra/scripts/e2e-local.mjs                 # local full lifecycle
# full + S3 + audit + DLQ:
CHECK_DLQ=1 BASE_URL=http://localhost:3000/api \
  AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_REGION=us-east-1 \
  AWS_ENDPOINT_URL=http://localhost:4566 \
  SQS_AI_ANALYSIS_DLQ_URL=http://localhost:4566/000000000000/warmthos-ai-analysis-dlq \
  SQS_NOTIFICATIONS_DLQ_URL=http://localhost:4566/000000000000/warmthos-notifications-dlq \
  SQS_WORKFLOW_EVENTS_DLQ_URL=http://localhost:4566/000000000000/warmthos-workflow-events-dlq \
  node infra/scripts/e2e-test.mjs
```
Open `/register`; create CITIZEN; create NGO + upload docs; admin verify;
NGO restock; citizen request; admin/NGO approve; volunteer deliver.
Locally **registration can create ADMIN** for testing; in production
Cognito + provisioning should control admin creation. Local auth JWT
`JWT_SECRET`, `JWT_EXPIRES_IN`. Cognito **email verification** only in
`VITE_AUTH_MODE=aws`; local `VITE_AUTH_MODE=local` skips Cognito.

## Repo layout
```text
backend/gateway/             API Gateway
backend/services/auth/       Auth & Profile
backend/services/relief-core/ Relief + inventory + matching + assignments
backend/services/ai-agent/   Python Strands + Bedrock/mock
backend/services/admin-audit/ Admin + audit + Step Functions callbacks
backend/services/notification/ SQS + in-app inbox + preferences + idempotency
backend/services/workflow-runner/ local SQS→AI→Relief workflow (local)
frontend/                    React + Tailwind + Vite
infra/localstack/            init-aws.sh
infra/step-functions/        relief-workflow.asl.json
infra/eventbridge/           rules.json
infra/iam/                   per-service policy templates
infra/monitoring/            CloudWatch alarms
infra/secrets/               Secrets Manager templates
infra/scripts/               e2e-local, e2e-test, sqs-to-stepfunctions
infra/terraform/             AWS baseline
docs/                        this documentation
```
Root `Readme.md`, `execute.md`, `docker-compose*.yml`, `.env*`.

## Troubleshooting
- **Ports in use:** `GATEWAY_PORT`, `FRONTEND_PORT`, `AUTH_PORT`, etc.;
  `docker compose down`.
- **Containers unhealthy:** `docker compose logs`, `docker exec
  warmthos-localstack-1 awslocal dynamodb list-tables`, check
  `infra/localstack/init-aws.sh`, `docker compose up -d --force-recreate`.
- **S3 presigned PUT `InvalidRequest` checksum:** fixed in services with
  `requestChecksumCalculation: 'WHEN_REQUIRED'`; ensure rebuilt containers.
- **`Query condition missed key schema element` / reserved keyword:**
  repository bugs fixed (`#region`, `#availability`; NGO list scan);
  rebuild `auth`.
- **AI `mock` vs `bedrock`:** `GET :3003/health`; `AI_MODE`; rebuild
  `ai-agent`. **Which LLM:** see [ai-agent.md](./ai-agent.md).
- **Request stuck `SUBMITTED` / `PENDING_APPROVAL`:** check Workflow
  Runner logs; SQS messages + DLQ; `warmthos-ai-analysis-queue`; relief
  recommendations `POST /internal/relief/recommendations`; `CHECK_DLQ`.
- **Validation failed approval:** matching checks `request_eligible`,
  `ngo_exists`, `ngo_verified`, `within_coverage`, `inventory_sufficient`,
  `volunteer_available`; NGO `VERIFIED`; `region` match; `categories`
  match; `coverageRadiusKm`; `availableQuantity >= quantity`; volunteer
  `AVAILABLE` + region + `volunteerId`; `assistanceType`; coordinates.
- **Notifications delayed:** SQS poll; `warmthos-processed-events`
  `DUPLICATE`; recipient `inApp` preference; DLQ.
- **DLQ messages:** `CHECK_DLQ=1`, inspect `awslocal sqs
  receive-message`, redrive; fix poison payload; don't delete test DLQ
  contents blindly.
- **E2E flakiness:** notification polling loop; SQS backlog; reset
  `docker compose down -v`.
- **Windows:** run bash scripts in Git Bash; quote paths with spaces
  (`"WarmthOS_AWS_Architecture (2).drawio"`); `npm` `.cmd`; CRLF
  warnings harmless.
