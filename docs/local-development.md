# Local Development

> Current runtime: `frontend`, `api`, `ai-agent`, and `localstack` (DynamoDB,
> S3, Secrets Manager). The former gateway, per-domain services, Redis, SQS,
> Step Functions, and EventBridge are retired. The deployed AWS environment
> runs the same services against managed AWS instead of LocalStack; its live
> URL, demo accounts, and current caveats are in
> [aws-setup.md](./aws-setup.md).

## Prerequisites

- **Node.js 20+** and `npm`.
- **Python 3.11**, `pip`, and `pytest` for the AI agent.
- **Docker + Docker Compose**; LocalStack image `localstack/localstack:3.8`.
- No LocalStack CLI is required (use `docker exec … awslocal`); AWS CLI is
  optional.
- For `APP_ENV=aws`: AWS account + credentials, Bedrock model access, and real
  DynamoDB, S3, Cognito, Secrets Manager, and optional Amazon Location.

## Environment

```bash
cp .env.example .env          # local
# cp .env.aws.example .env    # AWS mode (fill real values; see infra/terraform)
```

Single root `.env`. Local defaults are `APP_ENV=local`, `AI_MODE=mock`, and
`VITE_AUTH_MODE=local`. **Do not commit real secrets.** `.env` is ignored;
`.env.example` contains placeholders only.

The `/login` page has a **Demo login** box with Citizen, NGO, Volunteer, and
Admin buttons. Each button signs in with the matching credentials from the root
`.env`; set local-only demo passwords and generate the JWT/internal secrets
before starting the stack (for example, `openssl rand -hex 32`):

```dotenv
VITE_DEMO_CITIZEN_EMAIL=demo.citizen@warmthos.local
VITE_DEMO_CITIZEN_PASSWORD=
VITE_DEMO_NGO_EMAIL=demo.ngo@warmthos.local
VITE_DEMO_NGO_PASSWORD=
VITE_DEMO_VOLUNTEER_EMAIL=demo.volunteer@warmthos.local
VITE_DEMO_VOLUNTEER_PASSWORD=
VITE_DEMO_ADMIN_EMAIL=demo.admin@warmthos.local
VITE_DEMO_ADMIN_PASSWORD=
```

LocalStack hashes these local passwords at startup and seeds the users plus a
deterministic Blanket Run demo:
verified `ngo_demo_delhi` (owned by the demo NGO), demo volunteer profile
`vol_usr_demo_volunteer`, demo inventory (`BLANKETS` 60, `CLOTHES` 40, `FOOD`
80, `MEDICINES` 30, `SHELTER` 20), pending request `req_demo_blanket_run`, and
its recommendation row. Re-running `infra/localstack/init-aws.sh` resets those
seeded records. The box is always visible; a role button is enabled only when
both env values are set. In AWS mode the accounts must exist in Cognito. Demo
credentials are compiled into the frontend bundle, so use demo accounts only.
Rebuild the frontend after changing them.

## Run full stack with Docker Compose (recommended)

```bash
docker compose up -d --build --wait
```

- **Frontend:** http://localhost:5173
- **Unified API:** http://localhost:3000/api
- **AI Agent:** http://localhost:3003/health
- **API health:** http://localhost:3000/health and
  http://localhost:3000/api/health/services (public health omits service URLs;
  admin `/api/admin/system/health` performs a live AI probe)
- **LocalStack:** http://localhost:4566 (DynamoDB, S3, Secrets Manager)
- **Logs:** `docker compose logs -f api ai-agent localstack frontend`
- **Reset data:** `docker compose down -v` (reruns
  `infra/localstack/init-aws.sh` on the next start)
- **Reset seeded demo data on a running stack:**
  `MSYS_NO_PATHCONV=1 docker compose exec -T localstack bash /etc/localstack/init/ready.d/init-aws.sh`
  (Windows Git Bash); this overwrites seeded demo items but does not delete
  E2E-created items.
- **Blanket Run demo:** sign in as the demo NGO/Volunteer/Admin, open `/drives`
  (protected for `ADMIN`, verified `NGO`, `VOLUNTEER`), or browse static
  history at `/past-drives`.
- **Stop:** `docker compose down`

## Run outside Docker

Start LocalStack and bootstrap resources:

```bash
docker compose up -d localstack
docker exec warmthos-localstack-1 bash /etc/localstack/init/ready.d/init-aws.sh
```

Then run each app:

```bash
npm ci --prefix backend/api && npm start --prefix backend/api
cd backend/ai-agent && python -m pytest -q
cd backend/ai-agent && uvicorn app.main:app --host 0.0.0.0 --port 3003
npm ci --prefix frontend && npm run dev --prefix frontend
```

Set `AWS_ENDPOINT_URL=http://localhost:4566`, `AWS_ACCESS_KEY_ID=test`,
`AWS_SECRET_ACCESS_KEY=test`, and `AWS_REGION=us-east-1` when running the API
outside Docker against LocalStack. Local API defaults use
`AI_SERVICE_URL=http://localhost:3003`.

## AWS mode with Docker Compose

```bash
cp .env.aws.example .env    # fill real values (APP_ENV=aws, AI_MODE=bedrock, ...)
docker compose -f docker-compose.yml -f docker-compose.aws.yml up -d --build
```

LocalStack is disabled through its `local-only` profile. Real AWS credentials
are used; no Redis or queue services are required. For production deployment,
see [`../infra/terraform/README.md`](../infra/terraform/README.md) and
[`infrastructure.md`](./infrastructure.md).

## First-time smoke test

```bash
docker compose up -d --build --wait
curl http://localhost:3000/health
curl http://localhost:3000/api/health/services
curl http://localhost:3003/health
node --env-file=.env infra/scripts/e2e-local.mjs
node --env-file=.env infra/scripts/e2e-test.mjs
node --env-file=.env infra/scripts/e2e-blanket-run.mjs
```

The E2E scripts exercise registration, NGO verification, inventory, relief
request creation, in-process AI dispatch, approval, assignment, delivery,
notifications, S3 uploads, audit records, and report export. The Blanket Run
script additionally verifies `/relief/blanket-run` RBAC/safe DTOs,
open-for-claim stock reservation, withdraw/reopen compensation, atomic
volunteer claim, delivery fulfillment, and audit entries.

Public signup allows only `CITIZEN`, `NGO`, and `VOLUNTEER`. `ADMIN`
self-registration is disabled; generate a local admin JWT with `JWT_SECRET` or
provision an admin user directly.

## Repository layout

```text
backend/api/       Unified API: auth, relief, admin/audit, notifications
backend/ai-agent/  Python Strands + Bedrock/mock AI agent
frontend/                   React + Tailwind + Vite
infra/localstack/           LocalStack init-aws.sh
infra/iam/                  IAM policy templates (api.json, ai-agent.json)
infra/monitoring/           CloudWatch alarms
infra/scripts/              e2e-local.mjs, e2e-test.mjs, e2e-blanket-run.mjs
infra/terraform/            AWS baseline (api + ai-agent behind ALB)
docs/                       Project documentation
```

Root `Readme.md`, `execute.md`, `docker-compose*.yml`, and `.env*` remain at
the repository root.

## Troubleshooting

- **Ports in use:** adjust `API_PORT`, `AI_PORT`, `FRONTEND_PORT` in `.env`;
  run `docker compose down`.
- **Containers unhealthy:** `docker compose ps`, `docker compose logs`, then
  `docker exec warmthos-localstack-1 awslocal dynamodb list-tables`; check
  `infra/localstack/init-aws.sh`; retry with `docker compose up -d --wait`.
- **S3 presigned PUT `InvalidRequest` checksum:** the API sets
  `requestChecksumCalculation: 'WHEN_REQUIRED'`; rebuild `api` if needed.
- **`Query condition missed key schema element` / reserved keyword:** fixed in
  the API repositories (`#region`, `#availability`); rebuild `api`.
- **AI `mock` vs `bedrock`:** check `GET :3003/health` and `AI_MODE`; rebuild
  `ai-agent`. See [`ai-agent.md`](./ai-agent.md).
- **Request stuck before AI recommendation:** check `api` and `ai-agent` logs,
  confirm `AI_SERVICE_URL`, and check `GET :3003/health`.
- **Validation failed approval:** inspect `err.details` for
  `request_eligible`, `ngo_exists`, `ngo_verified`, `within_coverage`,
  `inventory_sufficient`, and `volunteer_available`; verify NGO status, region,
  categories, coverage radius, stock, volunteer status/region/ID, assistance
  type, and coordinates.
- **Notifications missing:** check the recipient's `inApp` preference,
  `NOTIFICATION_EVENT_ROUTING`, and `warmthos-processed-events` idempotency
  records. Delivery is in-process, so there is no queue or DLQ to inspect.
- **Windows:** run bash commands in Git Bash; quote paths with spaces; CRLF
  warnings from Git are harmless.
