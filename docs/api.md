# HTTP API Reference

> **Current runtime:** These endpoints are served by the unified `api`
> service (`backend/api`) at `http://localhost:3000/api` locally and at
> `https://<cloudfront-domain>/api` in the deployed AWS
> environment (CloudFront/WAF → ALB → `api`). The Gateway and per-domain
> services are retired.

All frontend traffic goes through the unified **API** at
`http://localhost:3000/api` (local). In AWS, CloudFront routes `/api/*` to the
internet-facing ALB (restricted to CloudFront's origin-facing prefix list),
which forwards to the `api` ECS service. The deployed health check
`GET https://<cloudfront-domain>/api/health/services` returned 200.
Internal API/AI calls resolve through Cloud Map private DNS
(`api.warmthos-aws.local:3000`, `ai-agent.warmthos-aws.local:3003`). Every
endpoint except `POST /api/auth/register`, `POST /api/auth/login`, health, and
`/api/health/services` requires `Authorization: Bearer <JWT>` (Cognito JWT in
`APP_ENV=aws`; local HS256 JWT in `APP_ENV=local`).

Common headers: `content-type: application/json`, `x-correlation-id`
(optional inbound; echoed + propagated; generated if absent). Requests are
validated (Zod server-side; frontend client-side); `429` rate limited per
IP/user (`RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`); `helmet`;
CORS `CORS_ORIGIN`. Client-supplied `x-user-*`, `x-internal-secret`,
`x-ngo-ids` headers are stripped; the API injects verified identity.

**Error envelope**

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "correlationId": "corr_…" } }
```

Codes include `UNAUTHORIZED`, `INVALID_TOKEN`, `FORBIDDEN`, `NOT_FOUND`,
`VALIDATION_ERROR`, `VALIDATION_FAILED`, `INSUFFICIENT_STOCK`,
`INVALID_STATE`, `REQUEST_NOT_FOUND`, `NGO_NOT_FOUND`,
`NGO_NOT_VERIFIED`, `VOLUNTEER_PROFILE_REQUIRED`,
`VOLUNTEER_NOT_AVAILABLE`, `ALREADY_CLAIMED`, `STOCK_RELEASE_FAILED`,
`EMAIL_EXISTS`, `RATE_LIMITED`, `UPSTREAM_ERROR`, `INTERNAL_ERROR`. `422
VALIDATION_FAILED` responses carry `err.details` = failed matching checks;
the relief/admin modules attach them and the unified API serializes `details`
back to callers.

**Roles.** `CITIZEN`, `NGO`, `VOLUNTEER`, `ADMIN`. Admin routes require
`ADMIN`; approval also permits authorized `NGO` scope; NGO routes scope to
own `ngoIds`; volunteer routes scope to `vol_<userId>` assignments.

---

## Unified API (`/api`, port 3000)

### Health
- `GET /health` → `{ status:"ok", service:"warmthos-api", timestamp }`
- `GET /api/health/services` → in-process modules + sanitized AI status
  `{ configured, reachable, status }` (no service URLs)
- `GET /health` on `ai-agent` (`:3003`)

### Auth module (`/api/auth/*`; `register` + `login` public; rest
authenticated)

### Relief module (`/api/relief/*`; authenticated)

### AI passthrough (`/api/ai/*`; authenticated; internal secret injected;
proxies the separate AI agent on `:3003`)

### Admin / Audit module (`/api/admin/*`; authenticated; admin or scoped NGO)

### Notifications module (`/api/notifications/*`; authenticated)

---

## Auth module (`/api/auth`; owned by unified API)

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
  (local JWT; AWS mode uses the Cognito session instead).

### Authenticated
- `POST /api/auth/sync` `{ name?, role? }` — sync Cognito identity → DynamoDB
- `GET /api/auth/me` → `{ user }`
- `POST /api/auth/refresh` → `{ user, token? }` — current profile and a fresh
  local JWT carrying the latest `role` and `ngoIds` (`token` omitted in AWS
  mode). Authenticated API requests also hydrate `role`, `email`, and
  `ngoIds` from the stored user profile.
- `GET /api/auth/me/ngos` → `{ ngos }` — NGOs linked to the current user via
  `ngoIds`, newest first, with `verificationStatus`, `rejectionReason`, and
  verification metadata.
- `PATCH /api/auth/me` — profile patch (`name`, `phone`, `region`,
  `preferences`, …); **notification preferences** field `inApp`/`in_app`
  ("safe preference flags"); unknown/unsafe fields rejected/ignored
- `POST /api/auth/ngos` — NGO registration
  ```json
  { "name": "…", "region": "…", "latitude": 28.6, "longitude": 77.2,
    "coverageRadiusKm": 30, "categories": ["BLANKETS","FOOD"],
    "address": "…", "contactEmail": "…", "contactPhone": "…" }
  ```
  → `201 { ngo, user, token? }`; `verificationStatus="PENDING"`;
  `ngoId=ngo_…`; owner = current user; `user.ngoIds` includes the new NGO;
  local mode also returns a refreshed JWT so the new link works immediately.
  NGO onboarding + document upload via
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

## Relief module (`/api/relief`; owned by unified API)

### Blanket Run live board
Accessible to `ADMIN`, verified `NGO` (at least one `VERIFIED` NGO in
`ngoIds`), and `VOLUNTEER`; citizens receive `403 FORBIDDEN`, and unverified
NGOs receive `403 NGO_NOT_VERIFIED`. All responses are safe operational DTOs:
no citizen identity/contact, descriptions, exact coordinates, open tokens, or
volunteer IDs.

- `GET /api/relief/blanket-run` `?region=&category=`
  → `{ generatedAt, filters, thresholds, viewer, summary, stock,
  openNeeds, pendingDemand, claimedPickups }`.
  - `viewer`: `{ role, canClaim, claimBlockedReason }`; volunteer claims
    require a profile, `availability=AVAILABLE`, and no active volunteer
    reservation (`VOLUNTEER_ALREADY_ASSIGNED`).
  - `summary`: stock/open/pending/pickup counts, `atRiskPickups`, `staleCount`.
  - `stock`: `{ region, category, available, reserved, ngoCount, lowStock,
    lastUpdatedAt, ageMinutes, stale }`.
  - `openNeeds`: `{ requestId, region, assistanceType, quantity, urgency,
    priorityScore, status, ngo:{ngoId,name,region}, pickupArea, openedAt,
    lastUpdatedAt, ageMinutes, stale, canWithdraw, canClaim }`. Open bundles
    remain visible to any board viewer, but withdraw is limited to admins or
    the owning verified NGO.
  - `pendingDemand`: grouped counts/quantities per region/category with
    newest/oldest timestamps, age, and stale flag.
  - `claimedPickups`: active `ASSIGNED|PICKED_UP|IN_TRANSIT` assignments with
    safe NGO/pickup/dropoff areas, progress-event-based risk (`atRisk`,
    `stalledMinutes`, threshold), `mine`, and volunteer name only for admins,
    the owning NGO, or the assigned volunteer. At-risk rows include read-only
    `backup` suggestions (`suggestedVolunteer`, `suggestedNgo`).
  - Stale threshold `LIVE_BOARD_STALE_MINUTES` (default 15); at-risk threshold
    `UNCLAIMED_ASSIGNMENT_MINUTES` (default 30), measured from the latest
    `assignment.events[].at`.
- `POST /api/relief/blanket-run/:requestId/claim` (`VOLUNTEER`) →
  `{ assignment }`. Requires an `OPEN_FOR_CLAIM` request, volunteer profile,
  and `AVAILABLE` status with no reservation; atomically reserves the
  volunteer and conditionally transitions `OPEN_FOR_CLAIM → ASSIGNED`,
  creates the assignment, rolls back the request and volunteer reservation on
  failure, and is atomic against concurrent claims (`409 ALREADY_CLAIMED`).
- `POST /api/relief/blanket-run/:requestId/withdraw` (`ADMIN`, owning verified
  `NGO`) → `{ requestId, status: "PENDING_APPROVAL" }`. Conditionally returns
  the request to pending and releases reserved stock; restores the open bundle
  if release fails (`500 STOCK_RELEASE_FAILED`).
- `POST /api/admin/recommendations/:requestId/open-for-claim`
  `{ ngoId }` (`ADMIN`, or verified `NGO` linked to `ngoId` and recommended for
  the request) → `{ requestId, status: "OPEN_FOR_CLAIM", ngoId, openedAt }`.
  Requires `PENDING_APPROVAL`, runs matching validation with
  `requireVolunteer: false`, atomically reserves stock, and transitions the
  request while storing `openToken`; on transition failure the reservation is
  released.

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
  identity; geocode; `REQUEST_SUBMITTED`; in-process AI dispatch;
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
  `lowStock`, … per category; TTL-cached; regional deficits
- `GET /api/relief/inventory/:ngoId` → `{ items }`
- `POST /api/relief/inventory/:ngoId`
  `{ category, availableQuantity, region? }` `201 { item }`. NGO users can
  only manage NGOs in `ngoIds`. Upsert **sets** `availableQuantity`
  (preserves `reservedQuantity`, `createdAt`; `RESTOCK` history delta).
  ADMIN unrestricted (API role + module checks).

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
  fulfills reserved inventory + request `DELIVERED` + notifications;
  `DELIVERED` and `CANCELLED` release the volunteer reservation.
- `POST /api/relief/assignments/:id/proof-url` `{ fileName, contentType }`
  → presigned S3 `PUT` (`warmthos-storage`, prefix `delivery-proofs/`); `proofKeys`

Assignment statuses `ASSIGNED | PICKED_UP | IN_TRANSIT | DELIVERED |
CANCELLED`. Request statuses `SUBMITTED | PENDING_APPROVAL |
OPEN_FOR_CLAIM | ASSIGNED | IN_TRANSIT | DELIVERED | CANCELLED | REJECTED`.
(`AI_ANALYZED` accepted in matching; `PENDING_APPROVAL` set after AI;
`OPEN_FOR_CLAIM` set by admin/NGO open-for-claim.)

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
- `POST /internal/relief/reject` — `{ requestId, reason?, actorId? }`
- `POST /internal/relief/checks/low-inventory` → `{ checked, alerts,
  threshold, items }`
- `POST /internal/relief/checks/expired-assignments` → `{ checked,
  escalated, maxAgeMinutes, assignments }`

---

## AI module (`/api/ai`; proxies AI Agent `:3003`; `x-internal-secret`; see
[ai-agent.md](./ai-agent.md))

- `POST /api/ai/analyze-request` `{ requestId }` → `Recommendation`
  (classification, urgency, `priorityScore`, transparent `reasoning`,
  `rankedNgos`, `candidateVolunteers`, `model`; strict Pydantic; `404`
  request not found; `403` invalid secret; `422/400` invalid input).
- `POST /api/ai/assistant` `{ question, context? }` → `{ answer, model }`
  (operational Q&A for NGO/Admin; approved read tools; no writes).
- `GET /health` → `{ aiMode, appEnv, … }`. Local checkout defaults to
  `aiMode=mock` (`mock-deterministic`); deployed tasks run `AI_MODE=bedrock`
  with Amazon Nova 2 Lite (`global.amazon.nova-2-lite-v1:0`), and live stored
  recommendations confirm model-generated output. The grounded
  `mock-fallback` is used only on Bedrock errors or throttling.

---

## Admin / Audit module (`/api/admin`; owned by unified API; `ADMIN` +
authorized `NGO`; `x-internal-secret` for internal endpoints/callbacks)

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
  filtered to eligible recommendation rows/`rankedNgoIds` for NGO role)
- `POST /api/admin/recommendations/:requestId/approve`
  `{ requestId(path), ngoId, volunteerId, volunteerName? }`
  → `{ assignment, validation, ... }`. Admin or recommended NGO calls the
  relief module's `approvalService` inline for re-validation + stock reserve +
  atomic volunteer reservation + assign + `REQUEST_APPROVED` notification.
  Stock and volunteer reservations are released if assignment creation fails.
  `422 VALIDATION_FAILED` (with `details`), `409`, `403`, `400`.
- `POST /api/admin/recommendations/:requestId/auto-assign`
  `{}` (Admin) or `{ ngoId }` (authorized recommended NGO) →
  `{ assignment, validation, selection }`.
  - Admin path selects the nearest `VERIFIED` NGO within
    `AUTO_DISPATCH_NGO_RADIUS_KM` and its coverage that serves the request
    category and has enough stock, then ranks `AVAILABLE` volunteers in the
    request region by Haversine distance to the NGO pickup with drop-off as a
    tie-break.
  - NGO path keeps the supplied `ngoId`, validates verification/coverage/
    category/stock, and selects the nearest available volunteer to that
    pickup.
  - The selected volunteer is atomically reserved; reservation conflicts are
    retried against the next ranked candidate with stock rolled back each time.
    If none succeeds the request remains `PENDING_APPROVAL`.
  - Errors: `422 REQUEST_LOCATION_REQUIRED`, `NGO_LOCATION_REQUIRED`,
    `NGO_NOT_ELIGIBLE`, `NO_ELIGIBLE_NGO`, `NO_ELIGIBLE_VOLUNTEER`,
    `VALIDATION_FAILED`; `409 INSUFFICIENT_STOCK`, `INVALID_STATE`,
    `VOLUNTEER_ALREADY_ASSIGNED`; `502 NGO_LOOKUP_FAILED`,
    `VOLUNTEER_LOOKUP_FAILED`, `ASSIGNMENT_LOOKUP_FAILED`.
  - Audit actions `REQUEST_AUTO_ASSIGNED` / `REQUEST_AUTO_ASSIGN_FAILED`;
    `selection` reports NGO/volunteer names, distances, and available stock.
- `POST /api/admin/recommendations/:requestId/open-for-claim` `{ ngoId }`:
  see Blanket Run live board above.
- `POST /api/admin/recommendations/:requestId/reject`
  `{ reason? }`; audit `REQUEST_REJECTED`; notification
  `REQUEST_REJECTED`; request `REJECTED`.
- `GET /api/admin/operations/overview` → rich operations KPIs: request
  status counts (`pending`, `openForClaim`, `submitted`, `assigned`,
  `inTransit`, `delivered`, `rejected`, `cancelled`, `total`), `pendingNgos`,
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
  `{ checked, breached, slaMinutes, requests }`; exposed as an internal
  check endpoint (no EventBridge rule in the current stack).

---

## Notifications module (`/api/notifications`; merged into unified API; authenticated)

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
- **Events (emitted upstream / supported by notifications module):**
  `REQUEST_SUBMITTED`, `AI_ANALYSIS_COMPLETED`, `REQUEST_APPROVED`,
  `REQUEST_REJECTED`, `ASSIGNMENT_CREATED`, `DELIVERY_COMPLETED`,
  `NGO_VERIFICATION`, `NGO_RECOMMENDATION`, `LOW_INVENTORY`,
  `PENDING_REQUEST_SLA`, `EXPIRED_ASSIGNMENT`, `WORKFLOW_FAILED`,
  `NOTIFICATION`, scheduled checks. (Any `event` / `type` string is
  accepted and recorded.) **Channels:** preference-aware in-app records;
  per-event + per-user `inApp` filtering. Events are dispatched
  in-process by the unified API (no queue or DLQ).
  **Audit** events recorded.

---

## Frontend API client (`frontend/src/config/api.js`)
- Axios `baseURL = VITE_API_BASE_URL` (local `http://localhost:3000/api`;
  deployed `https://<cloudfront-domain>/api`);
  attaches `Authorization: Bearer <Cognito JWT | local JWT>`;
  `x-correlation-id`; response interceptor surfaces `error.message` +
  `code`; token storage per `amplify.js` local fallback.
- Frontend routes + pages: see [frontend.md](./frontend.md).
