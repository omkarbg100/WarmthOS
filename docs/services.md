# Backend Microservices

> **Current runtime note:** the active backend is the unified `backend/api`
> (auth, relief, admin/audit, notifications) plus the separate
> `backend/ai-agent`. The deployed AWS environment runs `warmthos-api` and
> `warmthos-ai-agent` as ECS Fargate services behind a CloudFront-restricted
> ALB, with Cloud Map private DNS for internal calls and CloudFront + AWS WAF
> in front of the S3 SPA and `/api/*`; see
> [architecture.md](./architecture.md) and [aws-setup.md](./aws-setup.md).
> The six independently deployable services + workflow runner described below
> are historical and retired.

The historical design proposed six independently deployable backend services
plus one workflow runner (local poller or AWS SQS→Step Functions bridge).
Each service had its own `package.json`, `Dockerfile`, tests, configuration
loading, and repositories; the frontend talked only to the **Gateway**.

Common conventions:

- **Ports:** Gateway `3000`, Auth `3001`, Relief Core `3002`, AI Agent `3003`,
  Admin/Audit `3004`, Notification `3005`, Workflow Runner `3006`.
- **Root `.env` loading:** Node services load repo-root `.env` via `dotenv`;
  AI Agent loads it via `python-dotenv`. Docker Compose passes `env_file:
  ./.env`; `docker-compose.yml` overrides per-service hostnames.
- **Health:** `GET /health` on every service. Gateway also exposes
  `GET /api/health/services`.
- **Internal auth:** `x-internal-secret` must equal `INTERNAL_SERVICE_SECRET`
  on `/internal/*`, `/api/ai/*`, workflow, and admin callbacks.
- **Identity:** Gateway injects `x-user-id`, `x-user-role`, `x-user-email`,
  `x-ngo-ids`, `x-correlation-id`, `x-internal-secret`; incoming client
  identity headers are stripped.
- **Errors:** `{ error: { code, message, correlationId } }`; validation errors
  use `VALIDATION_ERROR`; `422 VALIDATION_FAILED` for matching failures
  (`err.details` carries failed checks); `429 RATE_LIMITED`; `401` / `403`.
- **Roles:** `CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`.
- **Optional X-Ray:** `ENABLE_XRAY=true` (gateway `middleware/xray.js`,
  AI agent `aws_xray_sdk`, trace header propagation).

---

## 1. Gateway Service (`backend/gateway/`, Node.js, `:3000`)

Custom API Gateway (not managed AWS API Gateway).

Responsibilities:

- Receive frontend requests at `/api/*`; route to downstream services:
  - `/api/auth/*` → Auth `:3001`
  - `/api/relief/*` → Relief Core `:3002`
  - `/api/ai/*` → AI Agent `:3003`
  - `/api/admin/*` → Admin/Audit `:3004`
  - `/api/notifications/*` → Notification `:3005`
  - `/internal/*` routing as configured (`infra/terraform` ALB also routes
    `/internal/*` in AWS).
- Public endpoints: `POST /api/auth/register`, `POST /api/auth/login`,
  `GET /health`, `GET /api/health/services`. Everything else requires
  `Authorization: Bearer <JWT>`.
- **Auth:** `middleware/auth.middleware.js` — local HS256 JWT
  (`JWT_SECRET`, `JWT_EXPIRES_IN`) when `APP_ENV=local`; Amazon Cognito JWKS
  (`COGNITO_ISSUER`, `COGNITO_CLIENT_ID`, JWKS at
  `<issuer>/.well-known/jwks.json`, issuer check; `custom:role`, `role`,
  `cognito:groups`, `ngoIds` claims; `sub`, `email`) when `APP_ENV=aws`.
- **Hygiene:** `helmet`, `cors` (`CORS_ORIGIN` / `FRONTEND_URL`,
  credentials), `x-correlation-id`, JSON request logging, `stripIdentityHeaders`.
- **Rate limiting:** `middleware/rateLimiter.middleware.js` — Redis-backed
  (`REDIS_URL`, `INCR` + `PEXPIRE`) per IP/user key, window
  `RATE_LIMIT_WINDOW_MS`, max `RATE_LIMIT_MAX_REQUESTS`; in-memory fallback;
  fails open on Redis errors.
- **Proxy:** `utils/proxyWithHeader.js` forwards verified identity + correlation
  + internal secret; `express-http-proxy`.
- **Config:** `config/env.js`. **Tests:** `tests/gateway.test.js`.
  **Container:** `backend/gateway/Dockerfile`.

## 2. Auth & Profile Service (`backend/services/auth/`, Node.js, `:3001`)

Application-level identity, roles, profiles; Amazon Cognito handles auth in
AWS; local JWT in local mode.

**Repository layer (DynamoDB):**

- `userRepository.js` — `warmthos-users` (PK `userId`, GSI `email-index`).
  Registration accepts `CITIZEN | NGO | VOLUNTEER | ADMIN` roles; local mode
  issues an HS256 JWT; AWS mode performs profile sync only (Cognito handles
  authentication; registration token is `null`).
- `ngoRepository.js` — `warmthos-ngos` (PK `ngoId`, GSI
  `region-status-index` HASH `region` RANGE `verificationStatus`).
  `listByStatus` returns all or filters `verificationStatus`
  (`VERIFIED | PENDING | REJECTED`); `scanAll`; `listByStatus` implemented
  with paginated scan + in-memory filter. NGO records: `ngoId`, `ownerUserId`,
  `name`, `region`, `latitude`, `longitude`, `coverageRadiusKm`, `categories`
  (`BLANKETS|CLOTHES|FOOD|MEDICINES|SHELTER`…), `verificationStatus`,
  `documents`, `contact*`, `address`, `verifiedBy`, `verifiedAt`,
  `rejectionReason`, `createdAt`, `updatedAt`.
- `volunteerRepository.js` — `warmthos-volunteers` (PK `volunteerId`, GSI
  `region-availability-index` HASH `region` RANGE `availability`).
  `listByRegionAvailability(region, availability)` uses
  `ExpressionAttributeNames` for reserved keywords; key condition
  `#region = :r AND #availability = :a`. Volunteer ids are `vol_<userId>`.
  Fields: `volunteerId`, `userId`, `name`, `region`, `latitude`, `longitude`,
  `skills`, `vehicle`, `availability`, `reservedForRequestId`, `reservationId`,
  `reservedAt`, `createdAt`, `updatedAt`. `reserveForRequest` / `releaseReservation`
  apply conditional updates using the reservation token.

**Services:** `services/authService.js`:

- Register / login / sync; password hashing; local JWT issuing / refresh
  (`refreshSession`); DB-hydrated request identity claims; profile retrieval
  + update; owned NGO list (`listUserNgos`); notification preferences; roles
  `CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`.
- **NGO registration:** `registerNgo`, updates user `ngoIds` and returns
  `{ ngo, user, token? }` (fresh local JWT); verification `PENDING` until
  admin approval; S3 presigned upload URLs for verification documents
  (`warmthos-storage` → `ngo-documents/<ngoId>/...`, `documents[]`
  tracked); `createNgoUploadUrl` restricted to NGO owner.
- **Volunteer:** `upsertVolunteer`, `setAvailability`
  (`AVAILABLE | BUSY | OFFLINE`).
- **NGO verification (internal):** `verifyNgo` sets `VERIFIED | REJECTED`,
  `verifiedBy`, `verifiedAt`, `rejectionReason`.
- **Matching reads:** `findNearbyNgos` (verified NGOs, `distanceKm` Haversine,
  `radiusKm`, `category`, `region`, `status`; sorted; `latitude/longitude`
  required; default radius 50 km; max 20); `listAvailableVolunteers`.
- **Validators:** Zod (`registerSchema`, `loginSchema`, `updateProfileSchema`,
  `ngoRegistrationSchema`, `uploadUrlSchema`, `volunteerProfileSchema`,
  `availabilitySchema`, `nearbyNgoQuerySchema`, `verifyNgoSchema`); weak
  password rejection; formatted errors.

**Public routes (`/api/auth/*`, authenticated unless noted):**

`POST /register`, `POST /login`, `POST /sync`, `GET /me`, `POST /refresh`,
`GET /me/ngos`, `PATCH /me`, `POST /ngos`, `GET /ngos`, `GET /ngos/:ngoId`,
`POST /ngos/:ngoId/documents/upload-url`, `POST /volunteers/profile`,
`PATCH /volunteers/availability`. Public `POST /register` + `POST /login`.

**Internal routes (`/internal/auth/*`, `x-internal-secret`):**

`GET /ngos`, `GET /ngos/nearby`, `GET /ngos/:ngoId`,
`POST /ngos/:ngoId/verify`, `GET /users/:userId`, `GET /volunteers`.

**Config:** `config/env.js`. **Tests:** `tests/auth.test.js`,
`tests/repositories.test.js`. **Container:** `Dockerfile`.

## 3. Relief Core Service (`backend/services/relief-core/`, Node.js, `:3002`)

Primary domain microservice.

**Repository layer (DynamoDB + history):**

- `requestRepository.js` — `warmthos-relief-requests`; PK `requestId`; GSIs
  `citizenId-createdAt-index`, `region-status-index`, `status-priority-index`.
  Request fields: `requestId`, `citizenId`, `citizenName`, `citizenEmail`,
  `region`, `assistanceType`, `quantity`, `urgency`, `description`, `photos`,
  `latitude`, `longitude`, `status`, `priorityScore`, `aiRecommendation`,
  `assignmentId`, `ngoId`, `volunteerId`, `createdAt`, `updatedAt`.
- `inventoryRepository.js` — `warmthos-inventory` (PK `ngoId`, SK `category`);
  `warmthos-inventory-history`. `availableQuantity`, `reservedQuantity`,
  `region`, timestamps. Low-stock threshold comes from env
  `LOW_INVENTORY_THRESHOLD` (default 5), not a per-item field.
  **Atomic `reserve`**: conditional update `ConditionExpression:
  attribute_exists(ngoId) AND availableQuantity >= :q`;
  `SET availableQuantity = availableQuantity - :q, reservedQuantity =
  if_not_exists(reservedQuantity, :zero) + :q`. `release`
  (`availableQuantity += q`, `reservedQuantity -= q`; condition
  `reservedQuantity >= :q`); `fulfill` (`reservedQuantity -= q`; condition
  `reservedQuantity >= :q`); returns `{ ok:false, reason }` on
  `ConditionalCheckFailedException` instead of overselling. `release` is
  called on `CANCELLED`, `fulfill` on `DELIVERED`. `reserve` result
  `INSUFFICIENT_STOCK`. History entries (`warmthos-inventory-history`)
  record actions incl. `RESERVE`, `RELEASE`, `FULFILL`, `RESTOCK`.
  `inventoryService.upsert` supports `mode: "ADD"` (increment available, for
  restock) or `"SET"` (overwrite available), default `SET`; `reservedQuantity`
  is preserved in both modes and history records the mode/quantity.
- `recommendationRepository.js` — `warmthos-recommendations`;
  `putForRequest`, `listByRequest`, `listByNgoStatus`; per-NGO ranked entries
  with reasoning/distance; recommendation summary on request `aiRecommendation`.
- `assignmentRepository.js` — `warmthos-assignments`; GSIs
  `volunteerId-status-index`, `status-createdAt-index`; query by volunteer,
  NGO, region, status, citizen; `list`, `queryByStatus`, `checkExpired*`.
  Assignment fields: `assignmentId`, `requestId`, `ngoId`, `volunteerId`,
  `volunteerName`, `category`, `quantity`, `pickup`, `dropoff`, `distanceKm`,
  `status`, `volunteerReservationId`, `proofKeys`, `events`, `createdAt`,
  `updatedAt`, `deliveredAt`.

**Services:**

- `requestService.js` — validate (Zod); create `SUBMITTED` request; S3
  presigned photo uploads (`warmthos-storage` →
  `relief-attachments/<requestId>/<ts>-<name>`); `photos[]` records key +
  `fileName` + `uploadedAt` at presigned-URL creation (not after actual
  PUT);
  geocode + location enrichment (Amazon Location `SearchPlaceIndexForText` in
  AWS; Haversine fallback local / on error); list/get with role scoping;
  `listByStatus`; publish `REQUEST_SUBMITTED`, `AI_ANALYSIS_REQUESTED`
  (SQS `warmthos-ai-analysis-queue`, body includes `requestId`),
  `REQUEST_SUBMITTED` notification. Update recommendation fields.
- `inventoryService.js` — upsert / restock NGO supplies per `category`
  (`BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`);
  `getNgoInventory`, `getItem`; `regionalSummary(region, category)`
  (Redis-cached `inventory:summary:*`, invalidation on change; `totals`,
  `items`); `reserve`, `release`, `fulfill`, `restore`; `checkLowInventory`
  (threshold; notifications `LOW_INVENTORY`; returns `{checked, alerts,
  items}`); `inventoryMatch`.
- `matchingValidationService.js` — deterministic backend validation:
  `request_eligible`, `ngo_exists`, `ngo_verified`, `within_coverage`
  (Amazon Location route in AWS / Haversine local; `coverageRadiusKm`;
  missing coordinates fail), `inventory_sufficient`, `volunteer_available`
  (region + `AVAILABLE`; `volunteerId` or `vol_<userId>`); `distanceKm`;
  `{ valid, checks, ngo, distanceKm }`.
- `recommendationService.js` — `apply(AI Recommendation)`; summary
  `{ status: PENDING_APPROVAL, assistanceType, urgency, priorityScore,
  reasoning, candidateVolunteers, rankedNgoIds, model, analyzedAt }`;
  `rankedNgos` persisted; request `PENDING_APPROVAL`; `AI_ANALYSIS_COMPLETED`
  + `NGO_RECOMMENDATION` notifications; `listByRequest`, `listByNgo`.
- `approvalService.js` — `approve({requestId, ngoId, volunteerId,
  volunteerName, actorId})`:
  1. request exists + state `SUBMITTED | AI_ANALYZED | PENDING_APPROVAL`
  2. re-run matching validation; `422 VALIDATION_FAILED` + `err.details`
  3. atomic `inventoryService.reserve`; `409 INSUFFICIENT_STOCK`
  4. atomically reserve the volunteer (`volunteers.reserveForRequest`) with a
     `rsv_<uuid>` token; `409 VOLUNTEER_ALREADY_ASSIGNED`
  5. create assignment (pickup from NGO; dropoff from request; `distanceKm`;
     `ASSIGNED`; `volunteerReservationId`; `events`); request `ASSIGNED`;
     on assignment failure release both volunteer reservation and stock
  6. recommendation status `ACCEPTED`; `aiRecommendation.approved*`
  7. `REQUEST_APPROVED` notification + workflow event; audit upstream
  - `reject({requestId, reason, actorId})` — request `REJECTED` +
    `rejectionReason`, `REQUEST_REJECTED`, audit.
- `autoDispatchService.js` — `autoAssign({ requestId, ngoId?, actorId })`;
  Admin path selects nearest stocked/verified NGO within
  `AUTO_DISPATCH_NGO_RADIUS_KM` + coverage and ranks available volunteers to
  pickup (drop-off tie-break); NGO path validates and keeps `ngoId`. Retries
  candidates on volunteer reservation conflicts (stock released per failed
  attempt); leaves request pending if none. Exposes `findNearestNgo` and
  `findVolunteerCandidates`.
- `assignmentService.js` — `create`, `updateStatus`, `list`, `getById`,
  `checkExpiredAssignments`, `proofUrl`. **Lifecycle transitions:**
  `ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED`; `CANCELLED` from any
  active state; `DELIVERED` / `CANCELLED` terminal. Request sync:
  `IN_TRANSIT` → `IN_TRANSIT`; `DELIVERED` → `DELIVERED` + inventory
  `fulfill` + `DELIVERY_COMPLETED`; `CANCELLED` → `CANCELLED` + inventory
  `release`; `DELIVERED` / `CANCELLED` also release the stored volunteer
  reservation. `PICKED_UP` changes assignment only. Volunteer restricted to own
  assignments (`volunteerId` / `vol_<userId>`). `ASSIGNMENT_CREATED`
  notification. Proof uploads S3 `warmthos-storage`, presigned PUT,
  key `delivery-proofs/<assignmentId>/<ts>-<name>`; `proofKeys` appended
  when proof URL is created. `checkExpiredAssignments` — unclaimed/stale escalation
  (`UNCLAIMED_ASSIGNMENT_MINUTES`, default 30); `checkExpired*` scheduled
  checks. Delivery proof + delivery events.
- `scheduled checks` — `POST /internal/relief/checks/low-inventory`,
  `POST /internal/relief/checks/expired-assignments`.

**Public routes (`/api/relief/*`, authenticated):** `POST /requests`,
`GET /requests`, `GET /requests/:id`, `POST /requests/:id/upload-url`,
`GET /inventory/summary/regional`, `GET /inventory/:ngoId`,
`POST /inventory/:ngoId`, `GET /recommendations`, `POST /assignments`,
`GET /assignments`, `GET /assignments/:id`, `PATCH /assignments/:id/status`,
`POST /assignments/:id/proof-url`. NGO inventory `POST` scoped to own
`ngoIds`. `POST /assignments` requires approval schema (direct assignment
requires matching validation too).

**Internal routes (`/internal/relief/*`, `x-internal-secret`):**
`POST /validate-request`, `POST /check-inventory`, `GET /requests`,
`GET /requests/:id`, `GET /inventory/summary/regional`,
`GET /inventory/:ngoId`, `GET /inventory/:ngoId/:category`,
`POST /recommendations`, `GET /recommendations/:requestId`, `POST /approve`,
`POST /reject`, `POST /checks/low-inventory`, `POST /checks/expired-assignments`.

**Validation schemas:** `createRequestSchema`, `uploadUrlSchema`,
`inventoryUpsertSchema`, `recommendationSchema`, `approvalSchema`,
`rejectSchema`, `assignmentStatusSchema`; `ASSISTANCE_TYPES`,
`URGENCIES`, `ASSIGNMENT_STATUSES`, `REQUEST_STATUSES`.

**Config:** `config/env.js` (DynamoDB tables, S3 buckets, SQS queues,
Redis `REDIS_URL` + `REDIS_KEY_PREFIX`, `RELIEF_CACHE_TTL_SEC`, location place
index / route calculator, `INTERNAL_SERVICE_SECRET`, `AUTH_SERVICE_URL`,
`S3_PUBLIC_ENDPOINT`, `S3_PRESIGN_EXPIRES_SEC`, `UNCLAIMED_ASSIGNMENT_MINUTES`,
`PENDING_SLA_MINUTES`, `LOW_INVENTORY_THRESHOLD`…). **Events:**
`lib/events.js`, `lib/sqs.js`, `lib/cache.js`, `lib/serviceClient.js`,
`lib/geo.js`, `lib/aws.js`. **Tests:** `tests/reliefCore.test.js`.
**Container:** `Dockerfile`.

## 4. AI Agent Service (`backend/ai-agent/`, Python FastAPI + Strands, `:3003`)

**Full details: [ai-agent.md](./ai-agent.md).** Summary:

- `app/main.py` — FastAPI; `POST /api/ai/analyze-request`
  (`{ requestId }` → `Recommendation`); `POST /api/ai/assistant`
  (`{ question, context }` → `AssistantResponse`); `GET /health`; internal
  secret header `x-internal-secret`; CORS; optional X-Ray.
- `app/agents.py` — deterministic grounded `build_recommendation`; Strands
  `Agent` + `BedrockModel` when `AI_MODE=bedrock`; approved read-only tools;
  `_refine_with_bedrock` fallback; `assistant`.
- `app/tools.py` — `get_relief_request`, `get_regional_inventory`,
  `find_eligible_ngos`, `find_available_volunteers` (read-only; internal
  secret; graceful `None`/empty on upstream failure; 8 s timeouts).
- `app/schemas.py` — Pydantic `Recommendation`, `RankedNgo`,
  `CandidateVolunteer`, `AssistantResponse`, `AnalyzeRequest`, `AssistantRequest`.
- `app/config.py` — `APP_ENV`, `AI_MODE`, `PORT`, `AWS_REGION`,
  `AWS_ENDPOINT_URL`, `BEDROCK_MODEL_ID`
  (`global.amazon.nova-2-lite-v1:0`), `INTERNAL_SERVICE_SECRET`,
  `RELIEF_SERVICE_URL`, `AUTH_SERVICE_URL`, `ENABLE_XRAY`, `LOG_LEVEL`.
- **Classification targets:** `BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`,
  `SHELTER`. **Urgency:** `LOW | MEDIUM | HIGH | CRITICAL`.
- **No consequential writes.** AI recommendations require backend validation +
  human approval.
- **Requirements:** `fastapi`, `uvicorn[standard]`, `strands-agents`, `boto3`,
  `pydantic`, `httpx`, `python-dotenv`, `pytest`, `aws-xray-sdk`;
  `requirements-aws.txt`. **Tests:** `tests/test_ai_agent.py`.
  **Container:** `Dockerfile`.

## 5. Admin / Audit Service (`backend/services/admin-audit/`, Node.js, `:3004`)

**Governance, human-in-the-loop, audit.**

**Repository:** `auditRepository.js` — `warmthos-audit-logs`; PK `auditId`;
GSIs `actorId-createdAt-index`, `entityId-createdAt-index` (provisioned;
`byActor` uses `actorId-createdAt-index`); immutable append
(`log`, no update/delete); `list(limit)`, `byActor`. `log` rejects
duplicate `auditId`. Entries: `auditId=aud_…`, `createdAt`, `actorId`,
`actorRole`, `action`, `entityType`, `entityId`, per-action `metadata` /
extra fields, `correlationId`. S3 `warmthos-storage` exports with
presigned download URLs; key prefix `audit-reports/<date>/`. JSON + CSV
serialization in `adminService` (`toCsv`, `csvCell`); `exportReport`.

**Service `adminService.js`:**

- `pendingNgos`; `verifyNgo(ngoId, { status: VERIFIED|REJECTED, reason },
  actor)`; NGO verification document download presigned URLs
  (`warmthos-storage`; key scoping to `ngo-documents/<ngoId>/`); audit
  `NGO_VERIFICATION`; notification `NGO_VERIFICATION`;
  `NGO_DOCUMENT_VIEW` audit on document downloads.
- `pendingRecommendations` (requests `PENDING_APPROVAL`, scope NGO/Admin);
  `approve` / `reject` / `autoAssign`. **Approve flow:** re-validate, reserve
  stock + volunteer, assign, audit `REQUEST_APPROVED`, notification
  `REQUEST_APPROVED`, workflow callback. **Auto-assign flow:** delegated to
  `reliefServices.autoDispatchService`, audit `REQUEST_AUTO_ASSIGNED` or
  `REQUEST_AUTO_ASSIGN_FAILED`; NGO callers must own and be recommended for
  the selected `ngoId`. **Reject:** audit `REQUEST_REJECTED`, notification
  `REQUEST_REJECTED`, workflow callback. **RBAC:** `ADMIN` or authorized
  `NGO` (request/NGO scope); `adminOnly = ADMIN | NGO`; `assertNgoScope`;
  `assertNgoRecommendationScope`. With a `taskToken`, `approve` only sends
  `SendTaskSuccess` (letting Step Functions `AssignResources` do the single
  reserve+assign); without a token it calls relief `/internal/relief/approve`
  inline. `reject` sends `SendTaskFailure` when a token is present. A
  workflow-events consumer records tokens server-side and notifies admins.
- `overview` — rich operations KPIs from Relief Core + Auth + audit:
  request status counts (`pending`, `submitted`, `assigned`, `inTransit`,
  `delivered`, `rejected`, `cancelled`, `total`), `pendingNgos`,
  `verifiedNgos`, `lowStockThreshold`, `lowStockCount`, `lowStock`,
  `inventoryTotals`, `regionalDeficits`, `recentRequests`, `recentActivity`.
  `checkPendingSla`
  (`config.pendingRequestSlaMinutes`, env `PENDING_REQUEST_SLA_MINUTES`,
  default 15; `warmthos-pending-request-sla` schedule); audit
  `PENDING_REQUEST_SLA_CHECK`; notifications `PENDING_REQUEST_SLA`.
- `listAudit`, `exportReport`. **Report keys:** `key`, `jsonKey`, `csvKey`,
  `bucket`, `downloadUrl`, `downloads: { json, csv }`, `count`.
- `NGO_RECOMMENDATION`, `REQUEST_*`, `NGO_VERIFICATION`, inventory +
  scheduled checks forwarded as notification events.

**Routes (`/api/admin/*`, `ADMIN`/authorized `NGO`):** `GET /ngos/pending`,
`POST /ngos/:ngoId/verify`, `GET /ngos/:ngoId/documents/download-url`,
`GET /recommendations/pending`, `POST /recommendations/:requestId/approve`,
`POST /recommendations/:requestId/auto-assign`,
`POST /recommendations/:requestId/open-for-claim`,
`POST /recommendations/:requestId/reject`, `GET /operations/overview`,
`GET /audit-logs`, `POST /reports/export`. **Internal:**
`POST /internal/admin/checks/pending-sla`. **Payloads:** `approveSchema`
(`requestId`, `ngoId`, `volunteerId`, `volunteerName?`, `taskToken?`),
`autoAssignSchema` (`ngoId?`), `openForClaimSchema` (`ngoId`),
`rejectSchema` (`requestId`, `reason?`, `taskToken?`), `verifySchema`.
**Config:** `config/env.js`. **Tests:** `tests/adminAudit.test.js`.
**Container:** `Dockerfile`.

## 6. Notification Service (`backend/services/notification/`, Node.js, `:3005`)

**Async notifications: in-app inbox; idempotent.**

**Repositories:** `notificationRepository.js` — `warmthos-notifications`
(PK `recipientId`, SK `notificationId`); `create`, `listForRecipient`,
`markRead`, `setPreferences`; `recipientId`, `notificationId`, `event`,
`title`, `message`, `requestId`, `assignmentId`, `recipientRole`, `channel`,
`read`, `readAt`, `createdAt`. `idempotencyRepository.js` —
`warmthos-processed-events`; conditional put `attribute_not_exists(eventId)`;
duplicate SQS deliveries safely ignored. `setPreferences` updates
`warmthos-users.preferences`.

**Service `notificationService.js`:** `handleMessage(body, messageId)`:

- **Idempotency** — `eventId = body.eventId || body.idempotencyKey ||
  (body.requestId && `${event}:${requestId}:${recipientId}`) || messageId`;
  `idempotencyRepo.claim` conditional put; `DUPLICATE` skipped; failed
  claimed events are released for retry.
- **In-app record** — when the `inApp` route + preference are enabled,
  `notificationRepo.create` `{ notificationId=ntf_…, recipientId (or
  'broadcast'), recipientRole (or SYSTEM), event (or type or 'EVENT'),
  title, message, requestId, assignmentId, channel: IN_APP, channels:
  ['inApp'], read: false, createdAt }`. Events passed through from upstream
  include `REQUEST_SUBMITTED`, `AI_ANALYSIS_COMPLETED`, `REQUEST_APPROVED`,
  `REQUEST_REJECTED`, `ASSIGNMENT_CREATED`, `DELIVERY_COMPLETED`,
  `NGO_VERIFICATION`, `NGO_RECOMMENDATION`, `LOW_INVENTORY`,
  `PENDING_REQUEST_SLA`, `EXPIRED_ASSIGNMENT`, `WORKFLOW_FAILED`, …;
  recipients are supplied by callers (citizen / NGO owner resolved upstream
  / volunteer / `admins` / NGO scope); `GET /api/notifications` merges
  `userId`, `ngoIds`, `vol_<userId>`, `admins` for `ADMIN`.
- **Preferences + event routing** — `setPreferences(userId, { inApp })`
  merges a safe boolean flag into `warmthos-users.preferences`;
  `POST /api/notifications/preferences`. `PATCH /api/auth/me` also accepts
  `preferences`. Missing recipient profile uses `{ inApp:true }`.
  `NOTIFICATION_EVENT_ROUTING` (or `EVENT_ROUTING`; JSON object) maps
  event type (or `DEFAULT` / `*` / `default`) to `[]`, `false`, `true`, a
  list containing `inApp`, or object overrides for `inApp`. Object routes
  start with `inApp` enabled; explicitly `false` disables it. Unconfigured
  events route to in-app, then per-user `inApp` removes disabled records.
  Preferences are checked per `recipientId`.
- **SQS consumer** on `warmthos-notifications-queue`
  (`ReceiveMessage`, `MaxNumberOfMessages=10`, `WaitTimeSeconds=1`,
  `VisibilityTimeout=30`, `POLL_INTERVAL_MS`; delete on success incl.
  `DUPLICATE`; leave for retry on thrown error; upstream SQS `DLQ`
  `warmthos-notifications-dlq`, `maxReceiveCount=3`); `start` / `stop`;
  `handleMessage`.

**Routes (`/api/notifications/*`, authenticated):** `GET
/api/notifications`, `PATCH /api/notifications/:id/read`, `POST
/api/notifications/preferences`. **Internal:** `POST
/api/notifications/internal/publish`. (Gateway mounts this service at
`/api/notifications`.) **SQS:** polls `SQS_NOTIFICATIONS_QUEUE_URL`; deletes on
success; leaves for retry on failure. **Tests:** `tests/notification.test.js`.
**Container:** `Dockerfile`.

## 7. Workflow Runner (`backend/services/workflow-runner/`, Node.js, `:3006`)

`WORKFLOW_TRIGGER_MODE` selects behavior:

- `local` (default for `APP_ENV=local`): in-process poller that runs a lighter
  workflow (AI analysis + recommendation).
- `stepfunctions` (deployed on ECS in AWS): consumes
  `warmthos-ai-analysis-queue` and calls `StartExecution` once per message
  using the ASL input (`workflowInput`), then deletes the message.

Details:

- Polls `warmthos-ai-analysis-queue` (`ReceiveMessage`, `MaxNumberOfMessages`
  5, `WaitTimeSeconds` 1, `VisibilityTimeout` 60); `POLL_INTERVAL_MS`.
- `processMessage` (local): `requestId` required;
  `POST /api/ai/analyze-request`; `POST /internal/relief/recommendations`;
  delete on success; on error log + leave for retry/DLQ; stats
  `{ processed, failed }`.
- `StartExecution` (stepfunctions): execution name
  `warmthos-<requestId>-<messageId>`; requires `STEP_FUNCTIONS_RELIEF_ARN`,
  `SQS_WORKFLOW_EVENTS_QUEUE_URL`, `SQS_NOTIFICATIONS_QUEUE_URL`,
  `INTERNAL_SERVICE_SECRET`, `STEP_FUNCTIONS_HTTP_CONNECTION_ARN`,
  `RELIEF_SERVICE_URL`, `AI_SERVICE_URL`. Terraform grants the task role
  `sqs:Receive/Delete/ChangeVisibility` + `states:StartExecution`.
- `GET /health` reports mode. In `docker-compose.aws.yml` the local runner
  container stays disabled (`profiles: [local-only]`); ECS runs the bridge.
- `infra/scripts/sqs-to-stepfunctions.mjs` remains the standalone reference.
- **Tests:** `tests/`. **Container:** `Dockerfile`.
