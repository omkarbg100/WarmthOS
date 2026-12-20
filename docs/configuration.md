# Configuration Reference

Single root `.env`, with templates `.env.example` (local) and
`.env.aws.example` (AWS). Backend services read the root `.env`; Docker
Compose passes it to containers; Vite reads `VITE_*` from the root through
`envDir: '..'`. Copy the relevant template to `.env` and fill in values; never
commit real secrets.

`APP_ENV` is the main mode switch: `local` or `aws`.

The current AWS deployment uses `APP_ENV=aws`, `AWS_REGION=ap-south-1`, and
`https://<cloudfront-domain>` as the frontend/CORS origin (API base
`https://<cloudfront-domain>/api`). See
[aws-setup.md](./aws-setup.md) for deployed resource IDs and demo accounts.

## Mode and ports

| Variable | Notes |
|---|---|
| `COMPOSE_PROJECT_NAME` | `warmthos` |
| `APP_ENV` | `local` or `aws` |
| `NODE_ENV` | `development`, `test`, or `production` |
| `LOG_LEVEL` | `info` by default |
| `FRONTEND_PORT` | `5173` |
| `API_PORT` | `3000` |
| `AI_PORT` | `3003` |

Inside containers the API listens on `PORT=3000` and the AI agent on
`PORT=3003`. ECS task definitions set these ports explicitly.

## Service URLs

| Variable | Local | AWS |
|---|---|---|
| `FRONTEND_URL` | `http://localhost:5173` | `https://<cloudfront-domain>` |
| `AUTH_SERVICE_URL` | `http://localhost:3000` | `http://api.warmthos-aws.local:3000` |
| `RELIEF_SERVICE_URL` | `http://localhost:3000` | `http://api.warmthos-aws.local:3000` |
| `AI_SERVICE_URL` | `http://localhost:3003` | `http://ai-agent.warmthos-aws.local:3003` |
| `S3_PUBLIC_ENDPOINT` | `http://localhost:4566` | empty |
| `CORS_ORIGIN` | `http://localhost:5173` | `https://<cloudfront-domain>` |

Terraform sets `CORS_ORIGIN` and `FRONTEND_URL` to the CloudFront URL in ECS
task definitions, and internal service URLs to Cloud Map private DNS names.
Browser API calls go to `https://<cloudfront-domain>/api/*`, which CloudFront
forwards to the ALB. In the current deployment these are
`https://<cloudfront-domain>` and
`https://<cloudfront-domain>/api`; the ALB origin is private to
CloudFront (not published; use `terraform output -raw alb_dns_name` locally).

## Security and auth

- `JWT_SECRET`, `JWT_EXPIRES_IN=12h` — local HS256 authentication; required
  locally and never committed. AWS mode uses Cognito instead.
- `INTERNAL_SERVICE_SECRET` — required on internal API/AI calls via
  `x-internal-secret`. Locally it comes from `.env`; in AWS it is injected from
  Secrets Manager. No default value is embedded in code or Terraform.
- `RATE_LIMIT_WINDOW_MS=60000`, `RATE_LIMIT_MAX_REQUESTS=120`.
- Cognito (AWS): `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`,
  `COGNITO_ISSUER` (`https://cognito-idp.<region>.amazonaws.com/<pool>`),
  and `AUTH_MODE=aws`.
- Frontend: `VITE_API_BASE_URL`, `VITE_AUTH_MODE=local|aws`,
  `VITE_AWS_REGION`, `VITE_COGNITO_USER_POOL_ID`,
  `VITE_COGNITO_CLIENT_ID`. Current deployment: `VITE_AUTH_MODE=aws`,
  `VITE_AWS_REGION=ap-south-1`, pool `<cognito-user-pool-id>`, client
  `<cognito-app-client-id>`.

## Demo role login

The login page displays one demo button per role when both values are
configured. Credentials are compiled into the frontend bundle, so use
dedicated demo accounts only and never real administrator credentials.

| Role | Email variable | Password variable |
|---|---|---|
| Citizen | `VITE_DEMO_CITIZEN_EMAIL` | `VITE_DEMO_CITIZEN_PASSWORD` |
| NGO | `VITE_DEMO_NGO_EMAIL` | `VITE_DEMO_NGO_PASSWORD` |
| Volunteer | `VITE_DEMO_VOLUNTEER_EMAIL` | `VITE_DEMO_VOLUNTEER_PASSWORD` |
| Admin | `VITE_DEMO_ADMIN_EMAIL` | `VITE_DEMO_ADMIN_PASSWORD` |

In local mode the buttons use `POST /api/auth/login`; in AWS mode they use
Cognito sign-in through Amplify. For GitHub Actions deployments, set the
email values as repository variables and passwords as repository secrets.
Docker Compose passes these values as frontend build arguments.

The deployed AWS demo identities are confirmed Cognito users
`demo.citizen@example.com`, `demo.ngo@example.com`,
`demo.volunteer@example.com`, and `demo.admin@example.com`. Their passwords are
supplied through GitHub Actions secrets or a local `.env` and are not committed
to the repository. See [aws-setup.md](./aws-setup.md#3-prepare-demo-users).
Their roles are written to Cognito `custom:role` and synced into DynamoDB on
first login.

## AI agent

- `AI_MODE=mock|bedrock`; local default is `mock`, AWS default is `bedrock`.
  The deployed tasks use `AI_MODE=bedrock`; live stored recommendations show
  model `global.amazon.nova-2-lite-v1:0`. If Bedrock calls fail or throttle,
  the service returns `mock-fallback` grounded responses.
- `BEDROCK_MODEL_ID=global.amazon.nova-2-lite-v1:0` (Amazon Nova 2 Lite,
  global inference profile; no Anthropic first-time-use form required).
- `AWS_REGION`, `AWS_ENDPOINT_URL` (LocalStack locally; empty on AWS),
  `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` (local LocalStack only; ECS uses
  task roles).
- `BEDROCK_GUARDRAIL_ID`, `BEDROCK_GUARDRAIL_VERSION` (optional).
- `AI_REQUEST_TIMEOUT_SECONDS=20`, `AI_CONNECT_TIMEOUT_SECONDS=5`,
  `AI_MAX_RETRIES=2`, `AI_MAX_PROMPT_CHARS=1500`,
  `AI_MAX_TOOL_OUTPUT_CHARS=4000`.
- `ENABLE_XRAY=false` by default; no X-Ray daemon is provisioned in baseline
  Terraform.

## Amazon Location

- `LOCATION_PLACE_INDEX=warmthos-place-index`
- `LOCATION_ROUTE_CALCULATOR=warmthos-route-calculator`
- `S3_PRESIGN_EXPIRES_SEC=900`

## DynamoDB

`DDB_USERS_TABLE`, `DDB_NGOS_TABLE`, `DDB_VOLUNTEERS_TABLE`,
`DDB_REQUESTS_TABLE`, `DDB_INVENTORY_TABLE`,
`DDB_INVENTORY_HISTORY_TABLE`, `DDB_RECOMMENDATIONS_TABLE`,
`DDB_ASSIGNMENTS_TABLE`, `DDB_AUDIT_LOGS_TABLE`,
`DDB_NOTIFICATIONS_TABLE`, `DDB_PROCESSED_EVENTS_TABLE`.

Defaults match the Terraform table names (`warmthos-users`,
`warmthos-ngos`, `warmthos-volunteers`, `warmthos-relief-requests`,
`warmthos-inventory`, `warmthos-inventory-history`,
`warmthos-recommendations`, `warmthos-assignments`, `warmthos-audit-logs`,
`warmthos-notifications`, `warmthos-processed-events`).

## S3

- `S3_BUCKET=warmthos-storage` locally and `warmthos-aws-storage` in the AWS
  template; Terraform provisions `warmthos-<environment>-storage`.
- Object prefixes: `relief-attachments/`, `ngo-documents/`,
  `delivery-proofs/`, `audit-reports/`.
- Legacy per-type bucket variables remain supported as fallbacks.

## In-process events and checks

- `NOTIFICATION_EVENT_ROUTING` (JSON; alias `EVENT_ROUTING`)
- `PROCESSED_EVENT_TTL_SEC=604800`
- `RELIEF_CACHE_TTL_SEC=60`
- `PENDING_REQUEST_SLA_MINUTES=15`
- `PENDING_REQUEST_SLA_ALERT_WINDOW_MINUTES=60`
- `UNCLAIMED_ASSIGNMENT_MINUTES=30`
- `LIVE_BOARD_STALE_MINUTES=15` (Blanket Run board stale-age threshold)
- `AUTO_DISPATCH_NGO_RADIUS_KM=100` (admin auto-assign search radius around the
  request before NGO coverage and stock checks)
- `EXPIRED_ASSIGNMENT_ALERT_WINDOW_MINUTES=60`
- `LOW_INVENTORY_THRESHOLD=5`
- `LOW_INVENTORY_ALERT_WINDOW_MINUTES=360`

Redis, SQS/SNS, Step Functions, and EventBridge variables from the earlier
multi-service design are no longer part of the runtime.

## Monitoring and deployment

- `CLOUDWATCH_LOG_GROUP_PREFIX=/warmthos/local` and
  `SECRETS_MANAGER_PREFIX=warmthos/local` are retained for local/reference
  configuration; Terraform creates `/warmthos/aws/api` and
  `/warmthos/aws/ai-agent` log groups.
- GitHub Actions `deploy.yml` uses secrets `AWS_REGION` (`ap-south-1` for the
  current stack), `AWS_ACCOUNT_ID`, `AWS_ACCESS_KEY`, `AWS_SECRET_ACCESS_KEY`,
  `ECS_CLUSTER`, `FRONTEND_S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`, plus demo
  passwords; variables `VITE_API_BASE_URL`, `VITE_COGNITO_*`, and demo emails.
  The repository is configured with these values and a dedicated
  least-privilege IAM user (`warmthos-github-deploy`); Terraform apply is
  still run separately from the workflow.
- Terraform outputs supply the CloudFront URL, frontend bucket, distribution
  ID, API base URL, ECS/ECR details, and Cognito IDs. Current live values are
  recorded in [aws-setup.md](./aws-setup.md#0-current-deployed-environment).
- The optional `deployment_docker.yml` workflow deploys Compose to a VPS over
  SSH and requires `DOCKER_*`/SSH secrets and a server `.env`.
