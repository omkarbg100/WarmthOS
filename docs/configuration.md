# Configuration Reference

Single root `.env`. Templates `.env.example`, `.env.aws.example`. All
services read repo-root `.env`; Docker Compose `env_file: ./.env` +
per-service overrides; frontend Vite `envDir: '..'` reads `VITE_*`.
Defaults in code are fallbacks; set explicitly in deployment. `APP_ENV` is
the only mode switch (`local` | `aws`). `is_local = app_env != "aws"`.
**Never commit real secrets.**

## Mode
- `COMPOSE_PROJECT_NAME=warmthos`
- `APP_ENV=local|aws`
- `NODE_ENV=development|test|production`
- `LOG_LEVEL=info`
- `ENABLE_XRAY=false` (gateway + AI X-Ray; `x-amzn-trace-id` propagation;
  `aws-xray-sdk`; per-service IAM `xray:PutTraceSegments`,
  `xray:PutTelemetryRecords`)

## Ports
`FRONTEND_PORT=5173`, `GATEWAY_PORT=3000`, `AUTH_PORT=3001`,
`RELIEF_PORT=3002`, `AI_PORT=3003`, `ADMIN_PORT=3004`,
`NOTIFICATION_PORT=3005`. Inside containers `PORT` per service.

## Service URLs
`FRONTEND_URL`, `GATEWAY_SERVICE_URL`, `AUTH_SERVICE_URL`,
`RELIEF_SERVICE_URL`, `AI_SERVICE_URL`, `ADMIN_SERVICE_URL`,
`NOTIFICATION_SERVICE_URL`, `S3_PUBLIC_ENDPOINT`. Local defaults
`http://localhost:300x`; Docker `http://auth:3001`, `http://relief-core:
3002`, `http://ai-agent:3003`, `http://admin-audit:3004`,
`http://notification:3005`. `CORS_ORIGIN`. `FRONTEND_URL`.
`S3_PUBLIC_ENDPOINT=http://localhost:4566`. `REDIS_URL`. `REDIS_KEY_PREFIX`.

## Security / auth / gateway
- `JWT_SECRET`, `JWT_EXPIRES_IN=12h` (local HS256; `sub`, `userId`, `email`,
  `role`, `ngoIds` claims)
- `INTERNAL_SERVICE_SECRET` — service-to-service `x-internal-secret`
- `RATE_LIMIT_WINDOW_MS=60000`, `RATE_LIMIT_MAX_REQUESTS=120`
- **Cognito (AWS):** `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`,
  `COGNITO_ISSUER` (`https://cognito-idp.<region>.amazonaws.com/<pool>`),
  optional `COGNITO_CLIENT_SECRET`, `VITE_COGNITO_*`. JWKS + issuer;
  `custom:role`, `role`, `cognito:groups`, `ngoIds`, `sub`, `email`.
- **Frontend:** `VITE_API_BASE_URL`, `VITE_AUTH_MODE=local|aws`,
  `VITE_AWS_REGION`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`
- `GATEWAY_SERVICE_URL`, `X-Ray`, `X-CORRELATION-ID` runtime.

## AI (see [ai-agent.md](./ai-agent.md))
- `AI_MODE=mock|bedrock`. **Currently `mock`.** `.env.aws.example`
  `bedrock`. Unset default: `mock` local / `bedrock` AWS.
- `BEDROCK_MODEL_ID=anthropic.claude-3-5-sonnet-20240620-v1:0` (Anthropic
  Claude 3.5 Sonnet on Amazon Bedrock; `strands.models.BedrockModel`)
- `AWS_REGION=us-east-1`; `AWS_ACCESS_KEY_ID`; `AWS_SECRET_ACCESS_KEY`
  (local LocalStack `test`/`test`; AWS prefer instance/task role); session
  token per AWS SDK if used; `AWS_ENDPOINT_URL` (local; cleared AWS).
- `BEDROCK_GUARDRAIL_ID`, `BEDROCK_GUARDRAIL_VERSION` — applied to Bedrock
  calls when `BEDROCK_GUARDRAIL_ID` is set.
- `AI_REQUEST_TIMEOUT_SECONDS`, `AI_CONNECT_TIMEOUT_SECONDS`,
  `AI_MAX_RETRIES`, `AI_MAX_PROMPT_CHARS`, `AI_MAX_TOOL_OUTPUT_CHARS` —
  timeouts/retries and prompt/tool-output caps.
- `PORT`, `AI_PORT`; `RELIEF_SERVICE_URL`, `AUTH_SERVICE_URL`;
  `INTERNAL_SERVICE_SECRET`; `ENABLE_XRAY`; `LOG_LEVEL`; `APP_ENV`.
- No `OPENAI_*`, no `ANTHROPIC_API_KEY`, no `OLLAMA_*`; LLM provider is
  Amazon Bedrock.

## AWS Location
- `LOCATION_PLACE_INDEX`, `LOCATION_ROUTE_CALCULATOR`, `LOCATION_PLACE_INDEX`,
  `LOCATION_ROUTE_CALCULATOR`; geocode `SearchPlaceIndexForText`; route
  `CalculateRoute`; Haversine fallback. `AWS_LOCATION_*` not used.
- `S3_PRESIGN_EXPIRES_SEC`; `S3_PUBLIC_ENDPOINT`.

## DynamoDB
`DDB_USERS_TABLE=warmthos-users`, `DDB_NGOS_TABLE=warmthos-ngos`,
`DDB_VOLUNTEERS_TABLE=warmthos-volunteers`,
`DDB_REQUESTS_TABLE=warmthos-relief-requests`,
`DDB_INVENTORY_TABLE=warmthos-inventory`,
`DDB_INVENTORY_HISTORY_TABLE=warmthos-inventory-history`,
`DDB_RECOMMENDATIONS_TABLE=warmthos-recommendations`,
`DDB_ASSIGNMENTS_TABLE=warmthos-assignments`,
`DDB_AUDIT_LOGS_TABLE=warmthos-audit-logs`,
`DDB_NOTIFICATIONS_TABLE=warmthos-notifications`,
`DDB_PROCESSED_EVENTS_TABLE=warmthos-processed-events`. `AWS_REGION`.
`AWS_ENDPOINT_URL`. `removeUndefinedValues`. `DYNAMODB_*` aliases not
unless read per service `config/env.js`.

## S3
`S3_BUCKET=warmthos-storage` (single bucket; object types isolated by prefix),
`S3_PRESIGN_EXPIRES_SEC=900`. Prefixes: `relief-attachments/`,
`ngo-documents/`, `delivery-proofs/`, `audit-reports/`. The legacy
`S3_ATTACHMENTS_BUCKET` / `S3_NGO_DOCUMENTS_BUCKET` / `S3_DELIVERY_PROOFS_BUCKET`
/ `S3_AUDIT_REPORTS_BUCKET` vars are still read as fallbacks when `S3_BUCKET`
is unset. Bucket CORS + public access blocking in production. `S3Client`
`requestChecksumCalculation=WHEN_REQUIRED`. LocalStack `forcePathStyle`.
`S3_PUBLIC_ENDPOINT`.

## SQS / Step Functions / EventBridge
- `SQS_AI_ANALYSIS_QUEUE_URL`, `SQS_AI_ANALYSIS_DLQ_URL`,
  `SQS_NOTIFICATIONS_QUEUE_URL`, `SQS_NOTIFICATIONS_DLQ_URL`,
  `SQS_WORKFLOW_EVENTS_QUEUE_URL`, `SQS_WORKFLOW_EVENTS_DLQ_URL`
  (+ `SQS_AI_ANALYSIS_QUEUE_DLQ_URL`, `SQS_NOTIFICATIONS_QUEUE_DLQ_URL`,
  `SQS_WORKFLOW_EVENTS_QUEUE_DLQ_URL`, `SQS_WORKFLOW_EVENTS_DLQ_URL`
  aliases for `CHECK_DLQ` in `e2e-test`); `SQS_VISIBILITY_TIMEOUT_SEC`,
  `SQS_MAX_RECEIVE_COUNT`; `POLL_INTERVAL_MS`
  (`sqs-to-stepfunctions.mjs`); `NOTIFICATION_POLL_MS`, `WORKFLOW_POLL_MS`
  (service pollers)
- `STEP_FUNCTIONS_RELIEF_ARN`, `STEP_FUNCTIONS_HTTP_CONNECTION_ARN`
  (used by `sqs-to-stepfunctions.mjs`; `STEP_FUNCTIONS_RELIEF_ARN` also
  injected to relief-core but currently unused); `STEP_FUNCTIONS_*`
- `EVENTBRIDGE_BUS_NAME=warmthos-events`; EventBridge `RATE(…)` rules;
  `CLOUDWATCH_LOG_GROUP_PREFIX=/warmthos/local`; `SECRETS_MANAGER_PREFIX`.

## Relief Core
- `PENDING_REQUEST_SLA_MINUTES` (Admin `config/env.js`
  `pendingRequestSlaMinutes`, default 15); event schedule
  `warmthos-pending-request-sla`. (Not a Relief Core var.)
- `UNCLAIMED_ASSIGNMENT_MINUTES=30`; `LOW_INVENTORY_THRESHOLD=5`;
  `RELIEF_CACHE_TTL_SEC=60`; `REDIS_KEY_PREFIX=warmthos:`; `REDIS_URL`;
  `SQS_AI_ANALYSIS_QUEUE_URL`, `SQS_NOTIFICATIONS_QUEUE_URL`,
  `SQS_WORKFLOW_EVENTS_QUEUE_URL`; `S3_BUCKET`. `RELIEF_SERVICE_URL`.
  `AUTH_SERVICE_URL`. `INTERNAL_SERVICE_SECRET`. `S3_PUBLIC_ENDPOINT`.
  `CORS_ORIGIN`.

## Admin / Audit
- `PENDING_REQUEST_SLA_MINUTES`; `SQS_NOTIFICATIONS_QUEUE_URL`;
  `S3_BUCKET`; `S3_PUBLIC_ENDPOINT`; `S3_PRESIGN_EXPIRES_SEC`;
  `AUTH_SERVICE_URL`, `RELIEF_SERVICE_URL`; `INTERNAL_SERVICE_SECRET`;
  `STEP_FUNCTIONS_RELIEF_ARN`; `DDB_AUDIT_LOGS_TABLE`; `PORT`; `APP_ENV`.

## Notification
`SQS_NOTIFICATIONS_QUEUE_URL`, `DDB_NOTIFICATIONS_TABLE`,
`DDB_PROCESSED_EVENTS_TABLE`, `DDB_USERS_TABLE`, `INTERNAL_SERVICE_SECRET`,
`NOTIFICATION_POLL_MS` (default 5000), `PORT`. Preference `inApp` is
applied to dispatch. `NOTIFICATION_EVENT_ROUTING` (alias `EVENT_ROUTING`)
JSON maps event type / `DEFAULT` / `*` / `default` to `inApp`, `[]`,
`false`, `true`, or object overrides for `inApp`. Unconfigured events route
to in-app, then per-user `inApp` removes disabled records.

## Workflow Runner
`SQS_AI_ANALYSIS_QUEUE_URL`, `AI_SERVICE_URL`, `RELIEF_SERVICE_URL`,
`INTERNAL_SERVICE_SECRET`, `AWS_REGION`, `AWS_ENDPOINT_URL`,
`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `WORKFLOW_POLL_MS`,
`PORT`, `NODE_ENV`, `APP_ENV`. `sqs-to-stepfunctions.mjs` additionally
`SQS_WORKFLOW_EVENTS_QUEUE_URL`, `SQS_NOTIFICATIONS_QUEUE_URL`, `POLL_INTERVAL_MS`,
`STEP_FUNCTIONS_RELIEF_ARN`, `STEP_FUNCTIONS_HTTP_CONNECTION_ARN`;
`RELIEF_SERVICE_URL`, `AI_SERVICE_URL`.

## Monitoring / secrets / deployment
- `CLOUDWATCH_LOG_GROUP_PREFIX`, `XRAY_*`, `ENABLE_XRAY`,
  `SECRETS_MANAGER_PREFIX`, `AWS_REGION`. Secrets Manager keys templates
  `app-secrets`, `bedrock`, `cognito`. Secret values must not appear in
  `.env.example`, docs, commits, logs.
- CI `.github/workflows/deploy.yml` secrets `AWS_REGION`, `AWS_ACCOUNT_ID`,
  `AWS_ACCESS_KEY`, `AWS_SECRET_ACCESS_KEY`, `ECS_CLUSTER`, `FRONTEND_S3_BUCKET`,
  `CLOUDFRONT_DISTRIBUTION_ID`; vars `VITE_*`. (Also `DOCKER_*` /
  `SSH_*` for `deployment_docker.yml`.) GitHub Actions `deploy.yml`
  deploys 7 ECS services (including `workflow-runner`) and runs a
  `terraform validate` job.
- `WORKFLOW_TRIGGER_MODE=local|stepfunctions` selects the workflow-runner
  mode; `STEP_FUNCTIONS_RELIEF_ARN`, `STEP_FUNCTIONS_HTTP_CONNECTION_ARN`.
- `PENDING_REQUEST_SLA_ALERT_WINDOW_MINUTES`,
  `EXPIRED_ASSIGNMENT_ALERT_WINDOW_MINUTES`,
  `LOW_INVENTORY_ALERT_WINDOW_MINUTES`, `PROCESSED_EVENT_TTL_SEC` control
  scheduled-check re-alert windows and processed-event TTL.

## What you can change (per execute.md contract)
Tone/length/format only per user; here configuration contract: name +
persona can be changed by developer; `APP_ENV`, `AI_MODE`, `BEDROCK_MODEL_ID`
select provider/model; **values / hard lines cannot be changed.** Service
URLs, table names, bucket names, queue URLs, `CORS_ORIGIN`, `JWT_SECRET`
(local), Cognito ids, `INTERNAL_SERVICE_SECRET`, rate limits, SLA
thresholds, `LOW_INVENTORY_THRESHOLD`, `UNCLAIMED_ASSIGNMENT_MINUTES`,
`RELIEF_CACHE_TTL_SEC`, X-Ray toggles are all defaults a
product/operator can
set within what higher levels leave open.
