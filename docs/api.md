# HTTP API Reference

All frontend traffic goes through the **Gateway** at
`http://localhost:3000/api` (local). AWS: ALB → Gateway `/api/*`. Every
endpoint except `POST /api/auth/register`, `POST /api/auth/login`, health,
and gateway `/api/health/services` requires `Authorization: Bearer <JWT>`
(Cognito JWT in `APP_ENV=aws`; local HS256 JWT in `APP_ENV=local`).

Common headers: `content-type: application/json`, `x-correlation-id`
(optional inbound; echoed + propagated; generated if absent). Requests are
validated (Zod server-side; frontend client-side); `429` rate limited per
IP/user (`RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`); `helmet`;
CORS `CORS_ORIGIN`. Client-supplied `x-user-*`, `x-internal-secret`,
`x-ngo-ids` headers are stripped; gateway injects verified identity.

**Error envelope**

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "correlationId": "corr_…" } }
```

Codes include `UNAUTHORIZED`, `INVALID_TOKEN`, `FORBIDDEN`, `NOT_FOUND`,
`VALIDATION_ERROR`, `VALIDATION_FAILED`, `INSUFFICIENT_STOCK`,
`INVALID_STATE`, `REQUEST_NOT_FOUND`, `NGO_NOT_FOUND`, `EMAIL_EXISTS`,
`RATE_LIMITED`, `UPSTREAM_ERROR`, `INTERNAL_ERROR`. `422
VALIDATION_FAILED` responses carry `err.details` = failed matching checks;
Relief Core attaches them, Admin surfaces them, and the Gateway serializes
`details` back to callers.

**Roles.** `CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`. Admin routes require
`ADMIN`; approval also permits authorized `NGO` scope; NGO routes scope to
own `ngoIds`; volunteer routes scope to `vol_<userId>` assignments.

---

## Gateway (`/api`, port 3000)

### Health
- `GET /health` → `{ status:"ok", service:"gateway", timestamp }`
- `GET /api/health/services` → aggregated `auth/relief/ai/admin/
  notifications` `UP|DOWN|DEGRADED` + status codes
- `GET /health` on every downstream service

### Auth passthrough (`/api/auth/*`, see Auth service; `register` + `login`
public; rest authenticated)

### Relief passthrough (`/api/relief/*`, authenticated; see Relief Core)

### AI passthrough (`/api/ai/*`, authenticated; see AI Agent; internal
secret injected)

### Admin passthrough (`/api/admin/*`, authenticated; see Admin/Audit)

### Notifications passthrough (`/api/notifications/*`, authenticated; see
Notification)

---

## Auth service (`/api/auth`, port 3001)

### Public
- `POST /api/auth/register`
  ```json
  { "email": "a@b.c", "password": "min8chars", "name": "…",
    "role": "CITIZEN|NGO|VOLUNTEER|ADMIN", "phone": "…", "region": "…",
    "ngoIds": [] }
  ```
  → `201 { user, token }` (`token=null` in AWS mode; local JWT locally;
  `user` excludes `passwordHash`). `409 EMAIL_EXISTS`. Password min 8;
  email format; name required. In `APP_ENV=aws`, Cognito should create the
  identity; this endpoint syncs profile.
- `POST /api/auth/login` `{ email, password }` → `{ user, token }`
  (local JWT; `needsVerification` surfaced by frontend in Cognito mode).

### Authenticated
- `POST /api/auth/sync` `{ name?, role? }` — sync Cognito identity → DynamoDB
- `GET /api/auth/me` → `{ user }`
- `PATCH /api/auth/me` — profile patch (`name`, `phone`, `region`,
  `preferences`, …); **notification preferences** field `inApp`/`in_app`
  ("safe preference flags"); unknown/unsafe fields rejected/ignored
- `POST /api/auth/ngos` — NGO registration
  ```json
  { "name": "…", "region": "…", "latitude": 28.6, "longitude": 77.2,
    "coverageRadiusKm": 30, "categories": ["BLANKETS","FOOD"],
    "address": "…", "contactEmail": "…", "contactPhone": "…" }
  ```
  → `201 { ngo }`; `verificationStatus="PENDING"`; `ngoId=ngo_…`; owner
  = current user. NGO onboarding + document upload via
  `POST /api/auth/ngos/:ngoId/documents/upload-url` `{ fileName,
  contentType }` → `{ uploadUrl, key, bucket, expiresIn }`; S3 `PUT`
  presigned; `documents[]` tracked; owner-only.
- `GET /api/auth/ngos` `?status=PENDING|VERIFIED|REJECTED`
- `GET /api/auth/ngos/:ngoId`
- `POST /api/auth/volunteers/profile`
  `{ name, region, latitude, longitude, skills[], vehicle?,
  availability }` → `{ volunteer }`; `volunteerId=vol_<userId>`
- `PATCH /api/auth/volunteers/availability`
  `{ availability: "AVAILABLE|BUSY|OFFLINE" }`

### Internal (`x-internal-secret`; not exposed to frontend)
- `GET /internal/auth/ngos` `?status=`
- `GET /internal/auth/ngos/nearby` `{ latitude, longitude, region,
  category, radiusKm?, status? }` → verified NGOs + `distanceKm`, sorted,
  `radiusKm` default 50, max 20; category filter against `categories`
- `GET /internal/auth/ngos/:ngoId`
- `POST /internal/auth/ngos/:ngoId/verify` `{ status: VERIFIED|REJECTED,
  reason? }`; `x-user-id` actor; `verifiedAt`, `verifiedBy`,
  `rejectionReason`
- `GET /internal/auth/users/:userId`
- `GET /internal/auth/volunteers` `?region=&availability=AVAILABLE`

---

## Relief Core (`/api/relief`, port 3002)

### Requests
- `POST /api/relief/requests` `201 { request }`
  ```json
  { "region": "Delhi", "assistanceType": "BLANKETS",
    "quantity": 2, "urgency": "HIGH", "description": "…",
    "latitude": 28.61, "longitude": 77.20, "photos": [], … }
  ```
  `assistanceType`: `BLANKETS|CLOTHES|FOOD|MEDICINES|SHELTER`; `urgency`:
  `LOW|MEDIUM|HIGH|CRITICAL`; `quantity` positive integer; optional
  coordinates; `region`; `description`. Status `SUBMITTED`; `requestId=
  req_…`; `citizenId`, `citizenName`, `citizenEmail` from verified
  identity; geocode; `REQUEST_SUBMITTED`; SQS `AI_ANALYSIS_REQUESTED`;
  photos optional.
- `GET /api/relief/requests` `?status=&region=&…` — role-scoped list
  (citizen own; NGO matched/recommended; admin all; volunteer assigned)
- `GET /api/relief/requests/:id` — role-scoped detail incl.
  `aiRecommendation`, `priorityScore`, `status`, `assignmentId`, events
- `POST /api/relief/requests/:id/upload-url` `{ fileName, contentType }`
  → presigned S3 `PUT` (`warmthos-storage`, prefix `relief-attachments/`,
  `S3_PUBLIC_ENDPOINT`, `S3_PRESIGN_EXPIRES_SEC`); request `photos` updated

### Inventory (categories `BLANKETS|CLOTHES|FOOD|MEDICINES|SHELTER`;
stock per `ngoId` + `category`; `availableQuantity`, `reservedQuantity`,
`region`, timestamps)
- `GET /api/relief/inventory/summary/regional` `?region=&category=`
  → `{ region, category, totals, items }`; totals `available`, `reserved`,
  `lowStock`, … per category; Redis-cached; regional deficits
- `GET /api/relief/inventory/:ngoId` → `{ items }`
- `POST /api/relief/inventory/:ngoId`
  `{ category, availableQuantity, region? }` `201 { item }`. NGO users can
  only manage NGOs in `ngoIds`. Upsert **sets** `availableQuantity`
  (preserves `reservedQuantity`, `createdAt`; `RESTOCK` history delta).
  ADMIN unrestricted (gateway role + service checks).

### Recommendations
- `GET /api/relief/recommendations` `?requestId=` or `?ngoId=&status=`
  (`PENDING_APPROVAL` default; `ACCEPTED`/`REJECTED`…). Per-NGO ranked
  entries + reasoning + summary; strict shape.

### Assignments
- `POST /api/relief/assignments` `201` — direct approval schema
  (`requestId`, `ngoId`, `volunteerId`, `volunteerName?`); runs full
  matching + atomic reserve + create (same `approvalService.approve`);
  `422 VALIDATION_FAILED`, `409 INSUFFICIENT_STOCK`, `409 INVALID_STATE`
- `GET /api/relief/assignments` `?volunteerId=&ngoId=&region=&status=&…`
- `GET /api/relief/assignments/:id`
- `PATCH /api/relief/assignments/:id/status`
  `{ status: "PICKED_UP|IN_TRANSIT|DELIVERED|CANCELLED" }`. Transitions
  `ASSIGNED→PICKED_UP→IN_TRANSIT→DELIVERED`; `CANCELLED` from active;
  `400 INVALID_TRANSITION`; `403` if volunteer not owner. `DELIVERED`
  fulfills reserved inventory + request `DELIVERED` + notifications.
- `POST /api/relief/assignments/:id/proof-url` `{ fileName, contentType }`
  → presigned S3 `PUT` (`warmthos-storage`, prefix `delivery-proofs/`); `proofKeys`

Assignment statuses `ASSIGNED | PICKED_UP | IN_TRANSIT | DELIVERED |
CANCELLED`. Request statuses `SUBMITTED | PENDING_APPROVAL | ASSIGNED |
IN_TRANSIT | DELIVERED | CANCELLED | REJECTED`. (`AI_ANALYZED` accepted in
matching; `PENDING_APPROVAL` set after AI.)

### Internal (`x-internal-secret`)
- `POST /internal/relief/validate-request` `{ requestId }` → `{ valid,
  checks, request }`
- `POST /internal/relief/check-inventory` `{ requestId, recommendation }`
  → applies recommendation; `{ inventoryChecked, inventorySufficient,
  checkedNgos, eligibleNgoIds, recommendationApplied }`. `recommendation`
  may arrive wrapped (`Body`/`body`/`ResponseBody`, JSON string).
- `GET /internal/relief/requests` `?status=PENDING_APPROVAL`
- `GET /internal/relief/requests/:id`
- `GET /internal/relief/inventory/summary/regional`
- `GET /internal/relief/inventory/:ngoId`
- `GET /internal/relief/inventory/:ngoId/:category`
- `POST /internal/relief/recommendations` `201` — **AI agent output**;
  `recommendationSchema`; stores recommendation; request `PENDING_APPROVAL`;
  `aiRecommendation`; notifications. Required `Recommendation` fields:
  `requestId`, `assistanceType`, `urgency`, `priorityScore` 0–100,
  `reasoning`, `rankedNgos[{ngoId, distanceKm?, reasoning}]`,
  `candidateVolunteers[{volunteerId, name?, distanceKm?}]`, `model`.
- `GET /internal/relief/recommendations/:requestId`
- `POST /internal/relief/approve` — `{ requestId, ngoId, volunteerId,
  volunteerName?, actorId? }` → `{ assignment, validation }`
- `POST /internal/relief/requests/:id/task-token` `{ taskToken, recommendation?,
  inventory? }` — records the Step Functions task token on the request
  (called by the admin-audit workflow-events consumer).
- `POST /internal/relief/reject` — `{ requestId, reason?, actorId? }`
- `POST /internal/relief/checks/low-inventory` → `{ checked, alerts,
  threshold, items }`
- `POST /internal/relief/checks/expired-assignments` → `{ checked,
  escalated, maxAgeMinutes, assignments }`

---

## AI Agent (`/api/ai`, port 3003; `x-internal-secret`; see
[ai-agent.md](./ai-agent.md))

- `POST /api/ai/analyze-request` `{ requestId }` → `Recommendation`
  (classification, urgency, `priorityScore`, transparent `reasoning`,
  `rankedNgos`, `candidateVolunteers`, `model`; strict Pydantic; `404`
  request not found; `403` invalid secret; `422/400` invalid input).
- `POST /api/ai/assistant` `{ question, context? }` → `{ answer, model }`
  (operational Q&A for NGO/Admin; approved read tools; no writes).
- `GET /health` → `{ aiMode, appEnv, … }`. **Currently `aiMode=mock`.**
  LLM: Amazon Bedrock Anthropic Claude 3.5 Sonnet
  (`anthropic.claude-3-5-sonnet-20240620-v1:0`, `BEDROCK_MODEL_ID`) when
  `AI_MODE=bedrock`; otherwise deterministic `mock-deterministic`.

---

## Admin / Audit (`/api/admin`, port 3004; `ADMIN` + authorized `NGO`;
`x-internal-secret` for internal callbacks)

- `GET /api/admin/ngos/pending` → `{ ngos }` (`PENDING`, doc keys,
  contact, region, coverage, categories, verification timestamps)
- `POST /api/admin/ngos/:ngoId/verify`
  `{ status: "VERIFIED|REJECTED", reason? }` → `{ ngo }`; verifies or
  rejects; `rejectionReason`; audit `NGO_VERIFICATION`; notify;
  `verifiedBy`. (Notification event `NGO_VERIFICATION`.)
- `GET /api/admin/ngos/:ngoId/documents/download-url` `?key=…` →
  presigned S3 download; key restricted to `ngo-documents/<ngoId>/`
- `GET /api/admin/recommendations/pending` → `{ requests }`
  (`PENDING_APPROVAL`, AI recommendation, ranked NGOs + reasoning,
  `priorityScore`, `urgency`, `candidateVolunteers`, `model`, `region`,
  `assistanceType`, `quantity`, `urgency`, citizen context; NGO scope
  filtered to eligible `ngoId`s for NGO role)
- `POST /api/admin/recommendations/:requestId/approve`
  `{ requestId(path), ngoId, volunteerId, volunteerName?, taskToken? }`
  → `{ assignment, validation, ... }`. With `taskToken`, Admin only calls
  Step Functions `SendTaskSuccess` and `AssignResources` performs the single
  re-validation + reserve + assign + `REQUEST_APPROVED` notification.
  Without a token, Admin calls Relief Core `/internal/relief/approve` inline.
  `422 VALIDATION_FAILED` (with `details`), `409`, `403`, `400`.
  `SendTaskFailure` is sent if the `SendTaskSuccess` callback itself fails.
- `POST /api/admin/recommendations/:requestId/reject`
  `{ reason?, taskToken? }`; audit `REQUEST_REJECTED`; notification
  `REQUEST_REJECTED`; `SendTaskFailure` when `taskToken`; request
  `REJECTED`.
- `GET /api/admin/operations/overview` → rich operations KPIs: request
  status counts (`pending`, `submitted`, `assigned`, `inTransit`,
  `delivered`, `rejected`, `cancelled`, `total`), `pendingNgos`,
  `verifiedNgos`, `lowStockThreshold`, `lowStockCount`, `lowStock`,
  `inventoryTotals`, `regionalDeficits`, `recentRequests`, `recentActivity`.
  The Admin dashboard consumes these directly.
- `GET /api/admin/audit-logs` `?limit=` → `{ logs }` (immutable;
  `auditId`, `actorId`, `actorRole`, `action`, `entityType`, `entityId`,
  `createdAt`, …; event `metadata` fields are stored per action;
  `correlationId` per service where supplied). Scans + in-memory sort +
  `slice(0, limit)`. No server-side filters;   `auditRepo.byActor` (GSI `actorId-createdAt-index`) exists in repo but
  isn't exposed on this route; GSI `entityId-createdAt-index` is
  provisioned but unused.
- `POST /api/admin/reports/export` → generate + store JSON + CSV to S3
  (`warmthos-storage`, `audit-reports/<date>/audit-<id>.json` /
  `.csv`); response `{ key, jsonKey, csvKey, bucket, downloadUrl,
  downloads: { json, csv }, count }`; `downloadUrl` = presigned JSON;
  `downloads.json` / `downloads.csv` presigned; audit `AUDIT_EXPORT`.
  **JSON + CSV.** CSV = union of all columns; cells JSON-encoded.
- **Scheduled:** `POST /internal/admin/checks/pending-sla` — pending
  requests older than `PENDING_REQUEST_SLA_MINUTES` /
  `pendingRequestSlaMinutes` (default 15); audit
  `PENDING_REQUEST_SLA_CHECK`; notifications `PENDING_REQUEST_SLA`;
  `{ checked, breached, slaMinutes, requests }`; EventBridge
  `warmthos-pending-request-sla` (rate 15 minutes).

---

## Notification (`/api/notifications`, port 3005; authenticated)

- `GET /api/notifications` → `{ notifications }` (recipient scope incl.
  NGO ids, `vol_<userId>`, `admins`; `notificationId`, `event`, `message`,
  `requestId`, `assignmentId`, `read`, `createdAt`, `channel`); unread
  counts per frontend
- `PATCH /api/notifications/:id/read` → `{ notification }`
- `POST /api/notifications/preferences` `{ inApp }` →
  `{ preferences }`. `inApp` defaults `true` unless explicitly `false`.
  Stored + merged on `warmthos-users.preferences`.
  `PATCH /api/auth/me` `{ preferences: { inApp?, in_app? } }` can also
  update profile preferences. `handleMessage` applies per-recipient
  `inApp` preference + per-event `NOTIFICATION_EVENT_ROUTING`;
  `inApp=false` suppresses in-app records; event restrictions remove
  in-app records. Preferences are checked per `recipientId`.
- `POST /api/notifications/internal/publish` (`x-internal-secret`; `202`)
  — manual event injection; body `{ event, recipientId, recipientRole,
  requestId?, assignmentId?, message, … }`; `eventId`/`idempotencyKey`
  generated `manual_<ts>`; duplicates ignored via `warmthos-processed-events`.
- **Events (emitted upstream / supported by notification service):**
  `REQUEST_SUBMITTED`, `AI_ANALYSIS_COMPLETED`, `REQUEST_APPROVED`,
  `REQUEST_REJECTED`, `ASSIGNMENT_CREATED`, `DELIVERY_COMPLETED`,
  `NGO_VERIFICATION`, `NGO_RECOMMENDATION`, `LOW_INVENTORY`,
  `PENDING_REQUEST_SLA`, `EXPIRED_ASSIGNMENT`, `WORKFLOW_FAILED`,
  `NOTIFICATION`, scheduled checks. (Any `event` / `type` string is
  accepted and recorded.) **Channels:** preference-aware in-app records;
  per-event + per-user `inApp` filtering. **Consumes**
  `warmthos-notifications-queue`;
  `warmthos-notifications-dlq`; retries `maxReceiveCount=3`.
  **Audit** events recorded.

---

## Workflow Runner (`:3006`; `x-internal-secret` for upstream)
- `GET /health` (reports `local-poller` vs `stepfunctions-trigger` mode).
- Internal consumption only; no public API. In `local` mode it consumes
  `warmthos-ai-analysis-queue`, calls AI + Relief Core; in `stepfunctions`
  mode (ECS/AWS) it starts one Step Functions execution per message.
  `infra/scripts/sqs-to-stepfunctions.mjs` remains a standalone reference.

---

## Frontend API client (`frontend/src/config/api.js`)
- Axios `baseURL = VITE_API_BASE_URL` (`http://localhost:3000/api`);
  attaches `Authorization: Bearer <Cognito JWT | local JWT>`;
  `x-correlation-id`; response interceptor surfaces `error.message` +
  `code`; token storage per `amplify.js` local fallback.
- Frontend routes + pages: see [frontend.md](./frontend.md).
