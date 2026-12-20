# Remaining Work — Full Audit

> **Historical document:** This audit reflects the retired multi-service
> architecture. The current runtime is `frontend + api + ai-agent +
> localstack`; see [`architecture.md`](architecture.md) for current state.
> Frontend password reset and email verification are explicitly out of scope.
>
> **Current deployment status (2026-12-19):** The AWS stack is live at
> `https://<cloudfront-domain>` in `ap-south-1`. Terraform apply,
> CloudFront/WAF, private S3 frontend, ECS Fargate services (1/1), Cloud Map
> private DNS, CloudFront-only ALB ingress, ALB/Cognito auth, demo-data
> seeding, health/CORS checks, and admin health have been verified against
> real AWS. Deployed tasks run `AI_MODE=bedrock`, and live stored
> recommendations show model `global.amazon.nova-2-lite-v1:0`; `mock-fallback`
> is used only on Bedrock errors or throttling. See
> [aws-setup.md](./aws-setup.md). Remaining current items are: the CloudFront
> Free flat-rate plan is not subscribed; the GitHub Actions release path is
> configured with repository secrets/variables and a dedicated IAM user;
> optional production hardening (custom domain/TLS, secret rotation, broader
> automated coverage) remains. The audit tables below describe the historical
> local multi-service design.

At the time of the original local audit, "verified" meant run in that checkout
with `APP_ENV=local` + `AI_MODE=mock` with all 28 unit/integration tests +
frontend build + both E2E scripts + DLQ checks green. "Not verified" meant
needing real AWS / Bedrock / Cognito / Step Functions / Terraform / browser,
or simply untested. The current AWS/Cognito/Terraform/frontend/Bedrock paths
have since been verified as noted above.

Fixes committed this session:

- `0d2737d` **fix(auth): repair NGO status + volunteer region DynamoDB
  queries** — `volunteerRepository.listByRegionAvailability`
  `ExpressionAttributeNames` for reserved `region` (+ `availability`);
  `ngoRepository.listByStatus` replaces invalid `region-status-index`
  query with paginated scan + `verificationStatus` filter; regression
  tests. *(This was breaking local E2E approval + NGO/volunteer matching.)*
- `3a45b51` **fix(s3,notifications): presigned PUT checksum + newest-first
  inbox; robust e2e** — `requestChecksumCalculation:'WHEN_REQUIRED'` on
  S3Clients (auth, relief-core, admin-audit); presigned-PUT checksum
  failure (`x-amz-checksum-crc32` `InvalidRequest`); notification
  `listForRecipient` pagination + `createdAt` newest-first + limit;
  regression test; `e2e-test` polling. *(S3 checksum found by E2E; inbox
  ordering found by code audit; presigned S3 uploads now verified E2E incl.
  NGO doc + request photo + proof + audit export.)*
- - `docs/` created; root `Readme.md` docs links; **docs accuracy** edits.
- `405f2b4` **fix(workflow,admin,relief): exactly-once human approval,
  idempotent scheduled checks, rich KPIs** — Admin approve with a `taskToken`
  now only sends `SendTaskSuccess` (no duplicate reserve); task tokens are
  recorded server-side via a relief internal endpoint + a workflow-events
  consumer in admin-audit; `SendTaskFailure` on failure; validation `details`
  propagate; `HumanApproval` timeout/heartbeat; duplicate `SendNotification`
  removed; windowed scheduled-check `eventId`s + processed-event TTL; inventory
  `SET`/`ADD`; rich `overview`; audit filters + `byEntity`; expired assignments
  cover `PICKED_UP`/`IN_TRANSIT`.
- `8340e07` **feat(aws): workflow-runner SQS→Step Functions bridge + hardening**
  — `WORKFLOW_TRIGGER_MODE=stepfunctions` StartExecution poller; workflow-runner
  IAM + ECS + CI deploy; admin-audit consumes workflow-events; Secrets Manager
  secret + ECS `secrets:` injection; S3 public-access-block/SSE/versioning/CORS;
  DynamoDB SSE+PITR + processed-events TTL; scoped Bedrock/callback IAM.
- `651874a` **feat(ai): Bedrock guardrails, timeouts, sanitized untrusted input**
  — guardrail id/version, boto3 timeouts/retries, token-usage logging,
  control-char/truncation sanitization + tool-output clipping, prompt-injection
  clauses, and tests.
- `54681ca` **feat(frontend): backend KPIs, audit filters, restock mode,
  approval details** — rich dashboard, server-side audit filters, inventory
  ADD/SET, approval from AI candidates + validation details, assignment cancel,
  Vite manualChunks.

---

## Step 1 — Project Setup, Environment & Local AWS Infrastructure
*(checklist Step 1.1–1.2 all `[x]` in execute.md)*

| Item | Status | Notes / remaining |
|---|---|---|
| Single root `.env`, `.env.example`, `.env.aws.example`; `APP_ENV=local\|aws`; ports; service URLs; AWS; Cognito; Bedrock; Location; DynamoDB; S3; SQS/SNS; Step Functions; EventBridge; Redis; `INTERNAL_SERVICE_SECRET`; `VITE_*`; `BEDROCK_MODEL_ID`; `AI_MODE` | **DONE + verified local** | `.env.example` `AI_MODE=mock`, Bedrock id; `.env.aws.example` `AI_MODE=bedrock`. Root `.env` `APP_ENV=local`, `AI_MODE=mock`. **Remaining:** real secrets stay out of Git; `.env` is local-only and removed from the repository and its history (rotate any value that was ever real). |
| Docker Compose full stack; LocalStack; Redis; 6 services + frontend; workflow runner | **DONE + verified** | `docker compose up -d --build`; 10 containers; `infra/localstack/init-aws.sh`. Checklist says 6; repo runs 7 backend services + frontend + infra in local. **Remaining:** LocalStack EventBridge rules + Step Functions auto-bootstrap; persistent volumes ok; production hardening. |
| LocalStack DynamoDB tables + GSIs; S3 buckets; SQS + DLQ `maxReceiveCount=3`; SNS `warmthos-alerts` | **MOSTLY** | Tables + GSIs match; buckets; queues + DLQ; SNS topic. **Remaining:** `warmthos-processed-events`, `warmthos-inventory-history` confirm; local `region-status-index` vs app scan; eventbridge local; DLQ redrive verification. |

## Step 2 — API Gateway Service
- **2.1 Config / server / middleware:** `loadConfig`, `PORT`, `APP_ENV`,
  `JWT_*`, `COGNITO_*`, `INTERNAL_SERVICE_SECRET`, `CORS_ORIGIN`,
  `RATE_LIMIT_*`, `REDIS_URL`, `helmet`, `cors`, `x-correlation-id`,
  JSON logs, `ENABLE_XRAY`; `stripIdentityHeaders`; verified identity
  injection. **DONE + tested. Remaining:** log redaction; request size
  limits; trusted proxy; security headers tuning; sanitize `x-correlation-
  id`; `VALIDATION_FAILED` `err.details` serialization.
- **2.2 Cognito JWT + Redis rate limit:** local HS256; Cognito JWKS +
  issuer; `custom:role`, `role`, `cognito:groups`, `ngoIds`, `sub`,
  `email`; Redis `INCR`+`PEXPIRE`; in-memory fallback; per IP/user.
  **DONE + tested local. Unverified:** real Cognito; role claims match
  Cognito setup; Redis production; per-route limits; `429` headers;
  distributed correctness. `x-internal-secret` stripped then injected.
- **2.3 Routing + health:** `/api/auth`,`/api/relief`,`/api/ai`,
  `/api/admin`,`/api/notifications`; public `/auth/register`,`/auth/login`;
  `/health`,`/api/health/services`. **DONE. Remaining:** expose
  `/internal/*` passthrough on gateway only if needed (Terraform ALB
  routes `/internal/*` separately); AI service is called with internal
  secret; `GET /api/ai/*` auth + injected secret; `x-amzn-trace-id` /
  `x-correlation-id`. Public `POST /api/auth/register` allows ADMIN
  registration locally; tighten production.
- **2.4 Container + tests:** `Dockerfile`, standalone `package.json`;
  `gateway.test.js`. **DONE. Remaining:** richer tests; `npm run lint`;
  coverage.

## Step 3 — Auth & Profile Service
- **Repository:** users + GSI `email-index`; NGOs + `region-status-index`;
  volunteers + `region-availability-index`; **`listByStatus` FIXED**;
  **`listByRegionAvailability` FIXED**; `scanAll`. **DONE + tested.**
- **Validation + logic:** Zod; register/login/sync; roles; preferences;
  profile; NGO register + verification docs + `PENDING→VERIFIED/REJECTED`;
  verification `rejectionReason`; volunteer profile + availability;
  `findNearbyNgos`; local JWT; Cognito sync; presigned NGO documents;
  internal endpoints. **DONE + tested local. Unverified:** Cognito JWKS
  end-to-end; Cognito groups `ADMIN`; SES email verification UX in
  production; S3 bucket policy; document content scanning.
- **Remaining:** admin provisioning for `ADMIN`; NGO document type/size
  validation; S3 key uniqueness + conflict; avatar/profile photos;
  phone; NGO session/NGO-list sync after registration and admin
  verification (DONE: fresh local token, `/auth/refresh`, hydrated
  DB claims, multi-NGO selector); audit `NGO_VERIFICATION` at auth or
  admin (admin logs); rate limits; password reset; session revocation;
  email verification server-side.
- **Container + tests** `Dockerfile`, `tests/auth.test.js`,
  `tests/repositories.test.js`. **DONE.**

## Step 4 — Relief Core Service
- **Repositories:** requests + `citizenId-createdAt-index`,
  `region-status-index`, `status-priority-index`; inventory + history;
  **conditional atomic reservation `availableQuantity >= :q`;**
  recommendations; assignments + `volunteerId-status-index`,
  `status-createdAt-index`. **DONE + tested incl. concurrency.**
- **Request:** validate; `SUBMITTED`; S3 presigned photos; **S3 checksum
  fixed**; `photos` recorded at URL creation; location `SearchPlaceIndexForText`
  + Haversine; `region`; `assistanceType`; `quantity`; `urgency`;
  `description`; `latitude`/`longitude`; `citizen*`. **DONE + E2E.**
- **Inventory:** per `ngoId`+`category`; `availableQuantity`;
  `reservedQuantity`; `region`; `upsert` with `mode: ADD|SET` (default
  SET; ADD increments; preserves reserved; `RESTOCK`); `reserve`, `release`,
  `fulfill`;
  atomic stock; `inventory history`; `regionalSummary`; Redis cache +
  invalidation; `checkLowInventory`. **DONE + tested. Remaining:**
  `regionalSummary` shape vs checklist; per-region `GET
  /api/relief/inventory/:ngoId`; restock semantics; per-category aliases;
  cache correctness under concurrency; stock reservation on `CANCELLED`
  after partial `IN_TRANSIT`; `reserved` `available` reconciliation
  scheduled; `inventory` snapshot export.
- **Matching:** `request_eligible`, `ngo_exists`, `ngo_verified`,
  `within_coverage`, `inventory_sufficient`, `volunteer_available`;
  `distanceKm`; `coverageRadiusKm`; `region`; `categories`; NGO
  `VERIFIED`; volunteer `AVAILABLE` + region; `volunteerId` /
  `vol_<userId>`; `quantity`. **DONE + tested. Remaining:** matching
  checks aren't returned to callers on `422` reliably (`err.details`
  attached but serialization); NGO `categories` validation at
  recommendation time relies on `findEligibleNgos`; request `assistance
  Type` category aliases; volunteer skills matching; volunteer capacity;
  time-window; priority re-sort; `within_coverage` uses NGO radius +
  request coords; route `CalculateRoute` verified only in AWS; `region`
  case-sensitivity.
- **Assignment:** `create`, `updateStatus`, `list`, `getById`, `proofUrl`,
  `checkExpiredAssignments`; `ASSIGNED→PICKED_UP→IN_TRANSIT→DELIVERED`;
  `CANCELLED`; `pickup`; `dropoff`; `distanceKm`; `category`; `quantity`;
  `volunteerName`; `events`; `proofKeys`; S3 proof presigned; **S3 checksum
  fixed**; `proofKeys` recorded at URL creation; `DELIVERED` + `fulfill`;
  `CANCELLED` + `release`; request `IN_TRANSIT`,`DELIVERED`,`CANCELLED`;
  `ASSIGNMENT_CREATED`, `DELIVERY_COMPLETED`. **DONE + E2E. Remaining:**
  request `PICKED_UP` not synced (only assignment); no assignment
  `CANCELLED` release if cancellation after `IN_TRANSIT`? release always
  on cancel; `DELIVERED` + `fulfill` failure only logged
  (`.catch(logger.warn)`); `checkExpiredAssignments` only `ASSIGNED`, no
  auto-cancel, no re-alert cadence; verify proof **upload completion**;
  proof type/size; `DELIVERY_COMPLETED` recipient + in-app; `events`
  `PICKED_UP` request not.
- **Approval:** `approvalService.approve`, `reject`; `ADMIN` + NGO via
  admin; matching; reserve; create; `aiRecommendation.approved*`;
  recommendation `ACCEPTED`; `REQUEST_APPROVED`,`REQUEST_REJECTED`;
  `audit` via admin; `Step Functions` callbacks via admin. **DONE +
  tested local.** See workflow gaps. **Remaining:** reject doesn't release
  reservation if rejection happens after reserve (reject only valid in
  `PENDING_APPROVAL`; safe); `SendTaskFailure` on approve validation
  failure when `taskToken`; `REJECTED` vs `CANCELLED`; `rejectedBy`;
  `rejectedAt`; `approvalSchema` `volunteerName`.
- **Routes + internal + scheduled:** all listed in
  [api.md](./api.md). `SQS_AI_ANALYSIS_QUEUE_URL`, `SQS_NOTIFICATIONS_*`,
  `SQS_WORKFLOW_*`. **DONE. Remaining:** `GET /api/relief/assignments`
  filters incomplete (`region`,`ngoId` in list? `query.region` passed;
  `query.ngoId` handling verify); `GET /api/relief/requests` query
  filters; `listByStatus`; `requestService` `photos` records before upload;
  `S3` `proofKeys` before upload; `GET /internal/relief/check-inventory`
  `recommendation` `PENDING` state interactions.
- **Container + tests** `Dockerfile`, `reliefCore.test.js`. **DONE.**

## Step 5 — AI Agent Service
- **FastAPI + Bedrock setup:** `fastapi`, `uvicorn`, `strands-agents`,
  `boto3`, `pydantic`, `httpx`, `python-dotenv`, `pytest`, `aws-xray-sdk`;
  `Dockerfile`; `requirements-aws.txt`. `BEDROCK_MODEL_ID`, service
  URLs, `INTERNAL_SERVICE_SECRET`, `AI_MODE=mock`, `AWS_REGION`,
  `AWS_ENDPOINT_URL`, `ENABLE_XRAY`. **DONE. Unverified:** real Bedrock.
- **LLM currently used:** none in current checkout `AI_MODE=mock`. When
  `AI_MODE=bedrock`, **Amazon Bedrock Anthropic Claude 3.5 Sonnet
  `anthropic.claude-3-5-sonnet-20240620-v1:0`**. **No other LLM.**
- **Approved read-only tools:** `get_relief_request`,
  `get_regional_inventory`, `find_eligible_ngos`,
  `find_available_volunteers`. **DONE + tested mocks. Remaining:** verify
  Strands tool registration against pinned Strands version (`_approved_
  strands_tools`); verify `invoke_async(structured_output_model=...)`
  API against pinned version; timeouts; retries; rate limits; cost
  controls; guardrails; PII scrubbing; prompt injection hardening from
  request text; `find_eligible_ngos` `region` matching; tool output
  truncation.
- **`POST /api/ai/analyze-request`:** classification `BLANKETS`,
  `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`; urgency `LOW`,`MEDIUM`,
  `HIGH`,`CRITICAL`; `priorityScore`; `reasoning`; `rankedNgos`;
  `candidateVolunteers`; `requestId`. **Strict Pydantic.** Recommendation
  stored; `PENDING_APPROVAL`. **DONE local mock.** Remaining verify
  Bedrock schema output.
- **`POST /api/ai/assistant`:** operational Q&A; `context`; read-only;
  grounded; `answer`,`model`. **DONE mock. Unverified Bedrock.**
- **Safety:** no consequential writes; human approval; backend validation;
  no invented facts; grounded fallback; `model` field; recommendation
  schema; least privilege. **Remaining:** formal prompt-injection tests;
  output fact checking; hallucination monitoring; AI eval suite; LLM
  observability; `BEDROCK_GUARDRAIL_*` not implemented; model
  versioning; regional model availability; provision Bedrock model access;
  scope IAM `bedrock:InvokeModel` from `*`; per-request cost tracking.
- **Grounded fallback chain details:** Strands → `_refine_with_bedrock`
  reasoning-only → deterministic `build_recommendation`. **Remaining
  hardening:** `_analyze_with_strands` bare `except Exception`; if
  Strands fails it calls `_refine_with_bedrock`, which may make a second
  Bedrock call; failure ordering; `rec.model` `mock-fallback`; nothing
  hard-fails; `_refine_with_bedrock` only rewrites `reasoning`, facts
  preserved in fallback; in Strands success path facts come from LLM +
  tools but backend re-validates. `_refine_with_bedrock` `anthropic_
  version=bedrock-2023-05-31`, `max_tokens=300`, prompt max 90 words;
  truncation 1500; `content` `text`; `Claude` message format.
- **Container + tests** `tests/test_ai_agent.py`. **Remaining:** test
  `assistant`; test `_analyze_with_strands`, `_refine_with_bedrock`,
  `_approved_strands_tools`, `_bedrock_model`, exception fallbacks,
  `AI_MODE` selection, `requestId`, `model`, `priorityScore`, `rankedNgos`
  normalization with mocked Strands + boto3; test against real Bedrock
  staging; pinned `strands-agents` version; Python `3.11`.

## Step 6 — Admin / Audit Service
- **Repository + S3 exports:** `warmthos-audit-logs` + GSIs;
  `actorId-createdAt-index`, `entityId-createdAt-index`; immutable
  append `attribute_not_exists(auditId)`; `list`; `byActor`; **JSON +
  CSV**; S3 `audit-reports`; presigned. **DONE + tested. Remaining:**
  `byEntity`; server filters; `auditId` collisions; audit `metadata`
  shape; `correlationId` on every action; retention + WORM; export
  scheduling; export `operations` snapshot included.
- **Flows:** pending NGOs; verify/reject; doc download; `verifiedAt`,
  `verifiedBy`, `rejectionReason`; `PENDING_APPROVAL`; approve/reject;
  re-validation; reserve; assign; `SendTaskSuccess`,`SendTaskFailure`;
  notification; audit; `checkPendingSla`; `overview`. **DONE +
  tested.** `NGO_VERIFICATION`, `REQUEST_APPROVED`, `REQUEST_REJECTED`,
  `AUDIT_EXPORT`, `PENDING_REQUEST_SLA_*`, `NGO_DOCUMENT_VIEW`.
- **RBAC:** `ADMIN`, authorized `NGO`; `assertNgoScope`;
  `assertNgoRecommendationScope`; `adminOnly`. **Remaining:** verify
  exactly which NGO roles can approve which NGOs in production; `ADMIN`
  creation; org scoping; `ngoIds`; `tenant`; `audit` read for NGO;
  `adminOnly` naming.
- **`overview` KPIs: DONE.** Backend returns rich operations KPIs: request
  status counts, `pendingNgos`, `verifiedNgos`, `lowStockThreshold`,
  `lowStockCount`, `lowStock`, `inventoryTotals`, `regionalDeficits`,
  `recentRequests`, `recentActivity`. Frontend dashboard consumes them.
- **Remaining:** verify `SendTaskSuccess` output matches ASL on real Step
  Functions; `taskToken` expiry handling; `SQS` callback fallback;
  notification + audit `correlationId`; `approval`
  `volunteerName`; `rejectSchema` `reason`; `rejectedAt`,`rejectedBy`;
  `PENDING_REQUEST_SLA` repeat-alert policy.
- **Container + tests** `Dockerfile`, `adminAudit.test.js`. **DONE.**

## Step 7 — Notification Service
- **Repository + idempotency:** `warmthos-notifications` `recipientId` +
  `notificationId`; `warmthos-processed-events` `attribute_not_exists
  (eventId)`; `setPreferences`. **DONE + tested.**
- **Consumer + dispatcher:** SQS `warmthos-notifications-queue`;
  `VisibilityTimeout`; retries; DLQ `maxReceiveCount=3`; delete on
  success + `DUPLICATE`; in-app records. Events. **DONE + tested local.**
- **Events supported:** `REQUEST_SUBMITTED`, `AI_ANALYSIS_COMPLETED`,
  `REQUEST_APPROVED`, `REQUEST_REJECTED`, `ASSIGNMENT_CREATED`,
  `DELIVERY_COMPLETED`, `NGO_VERIFICATION`, `NGO_RECOMMENDATION`,
  `LOW_INVENTORY`, `PENDING_REQUEST_SLA`, `EXPIRED_ASSIGNMENT`,
  `WORKFLOW_FAILED`, `NOTIFICATION`, scheduled. Checklist's
  `NGO_VERIFICATION_DECISION` name differs — actual emitted event is
  `NGO_VERIFICATION`. **Docs corrected.**
- **Preferences + event routing:** `{ inApp }` safe flag stored + merged +
  `POST /api/notifications/preferences` + auth profile; `handleMessage`
  checks per-recipient `inApp`; `inApp=false` suppresses in-app records;
  per-event `NOTIFICATION_EVENT_ROUTING` maps event type to `inApp`, `[]`,
  `false`, `true`, or object overrides; `DEFAULT`, `*`, `default` fallback.
  **App tests added.**
- **Ordering + truncation FIXED:** `listForRecipient` newest-first +
  `limit=50`, paginated; `service.list` merges recipients, re-sorts, and
  applies final `limit`. Per-recipient top-N slicing is safe for global
  top-N when per-recipient `limit` equals service `limit`. **Remaining:**
  `notificationId` UUID; no `createdAt` sort key; in-memory scan cost at
  scale.
- **Routes + tests** `GET`, `PATCH /:id/read`, `POST /preferences`,
  `POST /internal/publish`. `tests/notification.test.js` +
  `notificationRepository.test.js`. **Remaining:** `GET /` path;
  `preference` per event; `event` taxonomy; `readAt`; `archive`;
  `PENDING` retry poison; `DLQ` replay; `notification` `title` from body.
- **Scheduled-check idempotency: RESOLVED.** Windowed `eventId`s
  (`PENDING_REQUEST_SLA:<requestId>:<window>`,
  `EXPIRED_ASSIGNMENT:<assignmentId>:<window>`,
  `LOW_INVENTORY:<ngoId>:<category>:<window>`) dedupe within a window and
  re-alert in the next; processed events carry `expiresAt` TTL.
  `PENDING_REQUEST_SLA_CHECK` audit still appended per run by design.
- **Docs:** checklist `in_app`; actual `inApp`. Corrected.

## Step 8 — Workflow Orchestration
- **Step Functions ASL:** `ValidateRequest`, `AIAnalysis`, `CheckInventory`,
  `HumanApproval.waitForTaskToken` (timeout + heartbeat), `AssignResources`,
  `NotifyFailure`; `Retry` + `Catch`; `ResultPath`; internal secret;
  `connectionArn`. **DONE.** Verified locally E2E via Workflow Runner; real
  Step Functions execution still **unverified** (needs AWS).
- **SQS→Step Functions trigger: DONE.** `workflow-runner` is deployed on ECS
  in `WORKFLOW_TRIGGER_MODE=stepfunctions`; it consumes
  `warmthos-ai-analysis-queue` and calls `StartExecution` per message.
  Terraform task role + IAM (`workflow-runner.json`), ECS service, and CI
  build/deploy are wired. `infra/scripts/sqs-to-stepfunctions.mjs` remains a
  standalone reference. **Remaining:** verify on real AWS that executions
  start; optionally add LocalStack Step Functions/EventBridge auto-bootstrap
  for local parity.
- **Local Workflow Runner:** consumes AI queue; calls AI + relief
  recommendations; human approval separate. **Verified.** Local runner
  intentionally does not run the full ASL states; scheduled checks are manual.
- **Workflow correctness — RESOLVED in code:**
  - Exactly-once approval: Admin `approve` with `taskToken` only sends
    `SendTaskSuccess`; `AssignResources` is the single reserve+assign+notify.
    Token recorded server-side (relief endpoint + admin-audit workflow-events
    consumer). Without a token, admin calls relief approve inline.
  - Duplicate `SendNotification` removed; `approvalService` is the single
    `REQUEST_APPROVED` publisher.
  - `SendTaskFailure` sent on approve-callback failure and on reject when a
    token is present; validation `details` propagate to callers.
  - `HumanApproval` has `TimeoutSeconds`/`HeartbeatSeconds` + `Catch`.
  - **Still verify on real AWS:** `ValidateRequest` status vs
    `recommendationService.apply` ordering; HTTP-invoke result wrapping for
    `CheckInventory`; `Recommendation` enum parity; `AssignResources` `Retry`
    after partial success (single remaining at-least-once window).
- **EventBridge scheduled checks:** `warmthos-pending-request-sla` 15m;
  `warmthos-expired-assignment-check` 30m; `warmthos-low-inventory-check`
  6h. Emit `PENDING_REQUEST_SLA`, `EXPIRED_ASSIGNMENT`, `LOW_INVENTORY`;
  write audit. **Definitions DONE;** real EventBridge unverified; LocalStack
  rules not auto-loaded.
- **Scheduled checks (updated):** `checkPendingSla` uses createdAt /
  updatedAt; `checkExpiredAssignments` covers `ASSIGNED` / `PICKED_UP` /
  `IN_TRANSIT`; `checkLowInventory` uses `LOW_INVENTORY_THRESHOLD`.
  Idempotency uses **windowed `eventId`s** (pending/expired/low-stock window
  vars) with processed-event TTL, so runs within a window dedupe and later
  windows re-alert. **Remaining:** per-region/per-category thresholds,
  urgency-based SLA, auto-escalation/auto-cancel policy.
- **DLQ:** per-queue DLQ `maxReceiveCount=3`; CloudWatch; `CHECK_DLQ`;
  **Verified local DLQs empty.** Remaining DLQ redrive runbook; poison pill;
  retention; verify SNS DLQ; `maxReceiveCount` on real AWS.

## Step 9 — Frontend Application
- **App shell + auth:** Vite; Tailwind; React Query; Axios; Amplify
  Cognito + local fallback; `AuthContext`; `ProtectedRoute`; roles;
  login/register; Cognito email verification inline; API attaching JWT;
  `x-correlation-id`. **DONE + `npm run build`. Unverified:** browser
  E2E; real Cognito. **Remaining:** dedicated email-verification page;
  password reset; resend; MFA; session expiry; `401` re-auth; `role`
  claim mapping; `ngoIds` refresh; Amplify vs custom Cognito consistency;
  production CSP; source maps.
- **Citizen:** request form (`assistanceType`, `quantity`, `urgency`,
  `description`, location, photo); `BLANKETS/CLOTHES/FOOD/MEDICINES/
  SHELTER`; status timeline; `PENDING_APPROVAL`, `ASSIGNED`, `IN_TRANSIT`,
  `DELIVERED`, `REJECTED`, `CANCELLED`; `REQUEST_SUBMITTED`, AI
  `reasoning`, `priorityScore`, `rankedNgoIds`, `candidateVolunteers`,
  `model`; notifications. **MOSTLY.** Remaining verify `PICKED_UP`
  request-level; photo upload records key not verified; `S3` `PUT`
  `Content-Type`;   `contactPhone`, `citizenName`; `commitment`; region
  picker; city; `latitude`/`longitude`; address `SearchPlaceIndexForText`;
  `region`. (Frontend `NewRequest` doesn't currently expose
  `citizenName`/`contactPhone` fields; backend accepts + stores them.)
- **NGO:** onboarding; documents; `S3`; inventory `availableQuantity`
  `reservedQuantity`; `region`; `categories`; verified status; incoming
  recommendations + explanation; approve/reject; volunteer roster;
  **`Recommendations`** + **`NgoDashboard`**. **MOSTLY + verified
  backend.** Remaining verify `Recommendations` uses Admin vs relief
  endpoint + NGO scope; volunteer roster source; inventory **set** vs
  **add** restock semantic in UI; low-stock; `history`; `regional
  summary`; `approve` `volunteerName`; `ngoIds` session/list sync (DONE).
- **Volunteer:** availability `AVAILABLE|BUSY|OFFLINE`; profile; assigned
  queue; pickup/dropoff; `distanceKm`; statuses; `PICKED_UP`,`IN_TRANSIT`,
  `DELIVERED`; `CANCELLED`; proof upload; `proofKeys`. **DONE + backend
  E2E.** Remaining verify `CANCELLED` button in UI; maps; routing;
  `pickup` `dropoff` display; photo `Content-Type`.
- **Admin:** NGO pending; documents; approve/reject; recommendation
  queue; `Approve`/`Reject`; `reason`; `volunteerId`,`ngoId`;
  `taskToken`; `operations overview`; `regional deficits`; `low stock`;
  **audit logs**; **report export JSON + CSV**; `notification
  preferences`. **DONE:** rich backend KPIs + frontend dashboard, server
  audit filters, approval candidate NGOs/volunteers + validation details.
  **Remaining:** `export` presigned expiry; `search` server-side;
  **notification preferences application**; `PENDING_REQUEST_SLA` UI;
  `EXPIRED_ASSIGNMENT`.
- **Production build:** `npm run build` **success**; manual vendor chunk
  splitting configured. Remaining gzip/brotli; asset cache; `npm run lint`;
  tests; `Suspense`; error boundary; accessibility; i18n; responsive polish.
  **Docs name `docs/frontend.md`.**
- **Checklist naming drift:** actual admin route `/admin/approvals`,
  `/admin/audit`, not `/admin/audit-logs`,`/admin/ngos/pending`.
  Frontend `api.js`, `amplify.js` not `AuthContext`-only. Corrected.

## Step 10 — Security, Observability & CI/CD
- **IAM per-service least privilege:** `infra/iam/*.json`; Terraform
  loads `infra/iam/<service>.json`; `task` + `task_execution`;
  `step_functions`; `eventbridge_api_destination`. **DONE templates.**
  **Bedrock `Resource` scoped off `*` in `ai-agent.json`; callback IAM
  scoped.** **Remaining hardening:** other `*` resources; actual
  table/bucket names match provisioned `warmthos-*`; `SQS` + `SNS`
  resource scoping; Location scoping;
  Cognito `UpdateItem`; `Scan` necessity (`listByStatus` currently
  scan!); `region-status-index` query would reduce scan but requires
  region key; `requestRepository` scans?** verify `terraform plan`;
  `scope`; `aws_iam_role` conditions; `ExternalId`; OIDC CI.
- **Secrets:** `infra/secrets/*.template.json`; Secrets Manager; env;
  `.gitignore`. **DONE:** Terraform creates `warmthos/<env>/app` secret +
  version and injects `INTERNAL_SERVICE_SECRET` via ECS `secrets:`;
  task-execution role granted `secretsmanager:GetSecretValue`.
  **Remaining:** secret rotation; `COGNITO_CLIENT_SECRET`; wire
  `BEDROCK_GUARDRAIL_*` from Secrets Manager if desired; **do not commit
  `.env`; it is local-only and removed from tracked history**; rotate values
  if any real secret was ever committed.
- **Monitoring:** CloudWatch logs + JSON + correlation; DLQ alarm;
  ALB 5xx; Step Functions; error logs; X-Ray optional; EventBridge;
  `GET /health`. **Definitions + verify logs. Remaining:** real
  CloudWatch + X-Ray verification; dashboards; SLOs; metric filters
  content; `CLOUDWATCH_LOG_GROUP_PREFIX` actual log group match
  (`infra/iam` uses `/warmthos/${ENVIRONMENT}/<svc>`, Terraform log
  groups actual); X-Ray `sampling`; `aws-xray` `patch_all`; SQS/SNS
  trace links; Bedrock metrics; latency + cost + quality AI monitoring.
- **CI `deploy.yml`:** tests + frontend + ECR + ECS + Amplify/CloudFront
  (S3 implementation in workflow). **DONE definition:** builds/deploys
  `workflow-runner` and runs a `terraform validate` job. Unverified: run
  GitHub Actions; real AWS. **Remaining:** Terraform `plan`/`apply` in CI;
  migrations; test `deployment_docker.yml`; E2E in CI; DLQ checks; Bedrock
  staging; secrets from GitHub; environment approvals; `npm audit`; scans;
  canary; rollback; code coverage; `npm run lint`; `ruff`; `mypy`;
  Node 22; `CHANGELOG`. Frontend says **Amplify + CloudFront**; actual
  `deploy.yml` uses **S3 + CloudFront**, while Terraform baseline doesn't
  provision CloudFront / Amplify; choose target.
- **`deployment_docker.yml`:** SSH rsync + compose; `.env` required;
  health. **Definition. Unverified.**
- **Optional X-Ray:** gateway `ENABLE_XRAY`, header propagation, AI
  X-Ray; `infra/monitoring`. **Remaining verify trace propagation
  end-to-end.**

## Step 11 — End-to-End Integration Testing & Verification
- **`e2e-test.mjs`** full lifecycle incl. S3 photo + proof + S3 NGO doc
  + inventory + notifications + audit + export + DLQ; **pass locally
  with `CHECK_DLQ=1`.** **AWS E2E smoke** `e2e-test.mjs` `BASE_URL`
  + Cognito + real SQS DLQ + real S3 supported; **not run against real
  AWS.** `e2e-local.mjs` pass. `sqs-to-stepfunctions` test not in repo
  (commit message says test added but inspection shows script +
  `processMessage`, not separate test file; verify `infra/scripts`
  tests; **`infra` `node --test` not in CI**).
- **Final checks:** all service unit/integration `npm test`, `pytest`;
  frontend `npm run build`; `docker compose` smoke; **DLQ empty**;
  locally **verified**; **real AWS `docker-compose.aws` / Terraform /
  Step Functions / Bedrock remaining.** **Zero messages stuck in DLQs**
  locally verified for 3 DLQs; not re-scan after docs.
- **Step checklist `execute.md`** original checkboxes Steps 2–11 remain
  `[ ]` in source though implementations largely exist; this document
  reconciles. **Update `execute.md` checkboxes** for accuracy; don't mark
  remaining gaps as done. **Create `docs/` + update `Readme.md`.**

---

## Prioritized remaining work

### Status after AWS-wiring session (this checkout)

Resolved in code (unit/integration tested locally; **real-AWS verification
still pending**):

- **P0 #1** SQS→Step Functions trigger: `workflow-runner` in
  `stepfunctions` mode, deployed via Terraform/CI. Exactly-once approval +
  duplicate-notification resolved.
- **P0 #2** `SendTaskFailure` on approval failure with `taskToken`.
- **P0 #3** Scheduled-check idempotency: windowed `eventId`s, processed-event
  TTL, expanded expired-assignment stages.
- **P0 #5** Secrets Manager secret + ECS `secrets:` injection; Bedrock IAM
  scoped off `*`; S3/DynamoDB hardening (PITR, SSE, public-access block, CORS,
  versioning, TTL).
- **P0 #7 / #8** Inventory `SET`/`ADD`; validation `details` propagation.
- **P1** Rich `overview` KPIs; audit server filters + `byEntity`; AI guardrails/
  timeouts/sanitization; frontend KPIs, audit filters, restock mode, approval
  details, cancel; Vite code-splitting.
- **CI** Terraform `validate` job; `workflow-runner` build/deploy; env examples
  updated with trigger/guardrail/window/TTL vars.

Verified against real AWS for the current simplified runtime: CloudFront/WAF
and S3 frontend, ALB/ECS, CloudFront-only ALB ingress, Cloud Map private DNS,
Cognito auth/sync, Location/route, DynamoDB/S3/Secrets Manager, and Bedrock
Nova 2 Lite inference. Still open: LocalStack Step Functions/EventBridge
parity; CloudFront flat-rate subscription; custom domain/ACM; broader
lint/coverage/scans; and remaining production hardening.

### P0 — correctness / production blockers
1. ~~**AWS SQS→Step Functions trigger**~~ **RESOLVED** —
   `workflow-runner` `stepfunctions` bridge on ECS; **verify on real AWS**.
   Exactly-once approval / no double reservation / no double notification
   resolved in code.
2. ~~**SendTaskFailure on approval failure when `taskToken`**~~ **RESOLVED.**
3. ~~**Scheduled-check idempotency / re-alert**~~ **RESOLVED** — windowed
   `eventId`s + processed-event TTL.
4. **Real AWS verification (current simplified runtime)** — Cognito,
   Bedrock Nova 2 Lite, S3, Location, ECS, CloudFront/WAF, Cloud Map;
   `AI_MODE=bedrock`; `APP_ENV=aws`. **RESOLVED** (historical multi-service
   Step Functions/EventBridge/SQS paths were retired).
5. **Secrets** — ECS Secrets Manager injection **DONE**; `.env` is
   local-only and removed from repository history; Bedrock IAM scoped off `*`;
   rotate any value that may have been real. **DONE for current runtime.**
6. **Production DynamoDB/S3 hardening** — SSE + PITR + public-access-block +
   versioning + TTL **DONE**; still open: KMS customer-managed keys,
   `force_destroy=false`, `Scan` cost, content validation. **PARTIAL.**
7. ~~**Inventory `upsert` semantics**~~ **RESOLVED** — `mode: ADD|SET`.
8. ~~**Validation failure `details`** propagation~~ **RESOLVED** (human-readable
   rendering in Admin UI **DONE**).

### P1 — feature completeness
- ~~`overview` rich KPIs~~ **DONE** (pending SLA, verified NGOs, inventory +
  low stock, regional deficits, recent activity).
- ~~Audit server filters + `byEntity`~~ **DONE**; still open: export
  scheduling, `audit` `correlationId`.
- ~~`checkExpiredAssignments` expand `PICKED_UP` / `IN_TRANSIT`~~ **DONE**;
  still open: auto-escalation/auto-cancel policy, `PICKED_UP` request sync,
  `DELIVERED` failure recovery.
- Frontend: ~~KPIs, audit filters, restock mode, approval details, cancel~~,
  ~~Vite code-splitting~~ **DONE**; still open: email verification page,
  password reset, notification center search/preferences, maps, document
  content checks.
- `AI_MODE=bedrock` tests + Strands pinned version + `assistant` +
  `_analyze_with_strands` + `_refine_with_bedrock`; Bedrock Guardrails
  `BEDROCK_GUARDRAIL_ID`, `BEDROCK_GUARDRAIL_VERSION`; other
  `BEDROCK_MODEL_ID`s; cost; retries; timeouts; prompt-injection; AI
  evals; hallucination checks; token/cost observability.
- `sqs-to-stepfunctions` test; LocalStack Step Functions; EventBridge
  local; EventBridge re-alert; `e2e` `sqs-to-stepfunctions`.
- CI `terraform`; lint; tests; scans; frontend tests; frontend chunking;
  bundle; CSP; accessibility; `docs` automation.

### P2 — polish
- Terraform README stale note (says DynamoDB/Step Functions/EventBridge
  "remaining"; actually provisioned); root `Readme.md` align actual
  implementation + remaining; `execute.md` checkboxes; `docs` diagrams
  update `WarmthOS_AWS_Architecture (2).drawio`; `docs` API exact
  shapes; error `details`.
- Node version 22; `@aws-sdk` checksum `WHEN_REQUIRED` verified real
  S3 + LocalStack + AWS; S3 `Content-Type`; checksum `CRC32` real
  payload note: `WHEN_REQUIRED` lets S3 verify payload checksums it
  requires but doesn't *add* CRC32; verify real AWS + LocalStack.
- `SQS_*` alias names; `RELIEF_CACHE_TTL_SEC`; `NOTIFICATION_POLL_MS`;
  `WORKFLOW_POLL_MS`. (Corrected.)
- `docs/services` + `docs/configuration` generated checks; `doc-test`.
- `docs` say `delivery proof + delivery events`; `request PICKED_UP`
  clarify. `Recommendation` `model` actual values.

## Docs map
See [README.md](./README.md) index. `architecture.md`, `services.md`,
`api.md`, `ai-agent.md`, `workflow.md`, `frontend.md`, `data-model.md`,
`local-development.md`, `configuration.md`, `infrastructure.md`,
`testing.md`, `remaining-work.md`. Keep honest status in sync; don't
mark remaining items `[x]` without verification. **Which LLM:** see
[ai-agent.md](./ai-agent.md#1-which-llm-is-used-currently).
