# Testing

> Current runtime: test `backend/api`, `backend/ai-agent`,
> the frontend build, Docker Compose, and the three E2E scripts.
> Per-service gateway/relief-core/admin-audit/notification/workflow-runner
> commands are retired with those services. The deployed AWS environment was
> smoke-verified on 2026-12-17, with networking and health fixes rechecked on
> 2026-12-19 (see below); releases deploy through GitHub Actions after push to
> `main`, while Terraform apply remains separate.

## Quick verification

```bash
npm test --prefix backend/api
npm run build --prefix frontend
cd backend/ai-agent && python -m pytest -q

node --check infra/scripts/e2e-local.mjs
node --check infra/scripts/e2e-test.mjs
node --check infra/scripts/e2e-blanket-run.mjs
docker compose config --quiet
terraform fmt -check -recursive infra/terraform infra/monitoring
terraform -chdir=infra/terraform validate -no-color

docker compose up -d --build --wait
node --env-file=.env infra/scripts/e2e-local.mjs
node --env-file=.env infra/scripts/e2e-test.mjs
node --env-file=.env infra/scripts/e2e-blanket-run.mjs
git diff --check
```

Lint/typecheck: no repo-root ESLint, Prettier, `tsc`, ruff, or mypy config is
present. Use the tests and frontend build above.

## API tests

```bash
npm test --prefix backend/api
```

`backend/api/tests/api.test.js` uses Node's built-in test runner. It
covers password hashing, geo helpers, registration validation, health,
register/login, JWT identity, client header stripping, internal-secret
enforcement, relief request creation, in-process notifications,
preferences/idempotency, admin approval without Step Functions, the in-memory
rate limiter, and public/admin AI health sanitization and probing regressions.
`backend/api/tests/autoDispatch.test.js` covers
nearest stocked NGO/volunteer selection, explicit-NGO scoping, volunteer
reservation retry and stock rollback, missing-location/eligibility/no-candidate
failures, fail-closed active-assignment lookup, approval rollback, terminal
reservation release, and admin/NGO authorization + audit. `backend/api/tests/blanketRun.test.js` covers Blanket Run board
RBAC/privacy/filtering, stale and at-risk calculations with progress events,
read-only backup suggestions, open-for-claim scope and stock
reservation/rollback, atomic volunteer claim/profile/reservation gating,
approval failure release, withdraw ownership/compensation, and HTTP route
validation/delegation (including the auto-assign route).

## AI Agent tests

```bash
cd backend/ai-agent
python -m pytest -q
```

Covers deterministic mock recommendations, request classification,
prioritisation, tool fallbacks, and AI response validation.

## Frontend build

```bash
npm run build --prefix frontend
```

No frontend unit/E2E suite is configured; the production Vite build is the
frontend gate. Demo role login is configured through `VITE_DEMO_<ROLE>_EMAIL`
and `VITE_DEMO_<ROLE>_PASSWORD`; verify the demo box is visible and buttons are
enabled only for roles with both values set at build time.

## E2E scripts

Start the stack first:

```bash
docker compose up -d --build --wait
```

Local full lifecycle:

```bash
node --env-file=.env infra/scripts/e2e-local.mjs
```

Local full lifecycle plus S3 photos, audit, notifications, exports, and final
state checks:

```bash
node --env-file=.env infra/scripts/e2e-test.mjs
```

Blanket Run live-board flow (isolated region/inventory per run):

```bash
node --env-file=.env infra/scripts/e2e-blanket-run.mjs
```

`e2e-blanket-run.mjs` verifies citizen board denial, volunteer/NGO board
readiness, safe board DTOs, NGO open-for-claim with stock reservation,
withdraw/reopen compensation, atomic volunteer claim + repeat-claim rejection,
delivery/fulfillment stock accounting, admin auto-assignment, reservation-aware
claim blocking, cancellation release, and audit entries
(`REQUEST_OPENED_FOR_CLAIM`, `REQUEST_OPEN_CLAIM_WITHDRAWN`,
`REQUEST_CLAIMED`, `REQUEST_AUTO_ASSIGNED`); it prints
`E2E BLANKET RUN PASSED`.

All scripts default to `BASE_URL=http://localhost:3000/api`. They create their
own citizen, NGO, and volunteer users. Admin actions use `ADMIN_ACCESS_TOKEN`
when supplied, otherwise a local JWT signed with `JWT_SECRET`. There are no
DLQ checks because queues are retired.

AWS smoke test:

```bash
BASE_URL=https://<cloudfront-domain>/api \
ADMIN_ACCESS_TOKEN=<cognito-or-api-jwt> \
node infra/scripts/e2e-test.mjs
```

The Blanket Run script supports the same `BASE_URL`/`ADMIN_ACCESS_TOKEN`
overrides when run against AWS with AI dispatch and admin credentials
available.

### Current live AWS smoke checks (2026-12-17; networking/health rechecked 2026-12-19)

Checks against `https://<cloudfront-domain>` in `ap-south-1`:

- CloudFront returned 200 for `/`, `/login`, `/favicon.svg`, and built JS/CSS
  assets (including SPA fallback).
- `GET /api/health/services` returned 200 with sanitized status (no service
  URLs); CORS preflight returned 204.
- Public shelters returned 200.
- Cognito initiate-auth succeeded for all four demo accounts; `/api/auth/sync`,
  `/api/auth/me`, and the admin health endpoint returned 200.
- `/api/admin/system/health` reported API `UP` and AI reachable with mode and
  environment, without URLs.
- ECS `warmthos-api` and `warmthos-ai-agent` were steady at 1/1 tasks,
  registered in Cloud Map under `warmthos-aws.local`, and ALB targets were
  healthy. Direct ALB access timed out because ingress allows only CloudFront's
  origin-facing prefix list.
- AI state: deployed tasks run `AI_MODE=bedrock`; live stored recommendations
  show model `global.amazon.nova-2-lite-v1:0`. The grounded `mock-fallback` is
  used only on Bedrock errors or throttling.

## Infrastructure checks

```bash
docker compose config --quiet
terraform fmt -check -recursive infra/terraform infra/monitoring
terraform -chdir=infra/terraform init -backend=false -input=false
terraform -chdir=infra/terraform validate -no-color
```

`terraform validate` requires provider initialization once. The lock file is
`infra/terraform/.terraform.lock.hcl`.

## CI

`.github/workflows/deploy.yml` runs:

1. API tests, AI tests, and the frontend production build.
2. `terraform fmt`/`validate` checks (Terraform apply is not automatic).
3. On deployment: build/push images for `warmthos-api` and
   `warmthos-ai-agent` (`:$SHA` and `:latest`), update both ECS services and
   wait for stability, build/sync the frontend with `--delete`, and invalidate
   CloudFront.

The repository is configured with the workflow secrets/variables and a
dedicated least-privilege IAM user (`warmthos-github-deploy`); Terraform apply
is still run separately. No retired service images or queue/Step Functions
checks are part of CI.

## Pass criteria

- API tests: 31/31 pass (includes NGO registration/session/claim hydration and
  AI health sanitization regressions).
- AI tests: 11/11 pass.
- Frontend build succeeds.
- `e2e-local.mjs` and `e2e-test.mjs` print `E2E PASSED`;
  `e2e-blanket-run.mjs` prints `E2E BLANKET RUN PASSED`.
- `docker compose config` succeeds.
- Terraform `fmt -check` and `validate` succeed.
- `git diff --check` reports no whitespace errors.

Git may print LF→CRLF warnings on Windows; they are not test failures.
