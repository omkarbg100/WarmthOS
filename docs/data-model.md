# Data Model

> **Current runtime note:** LocalStack and Terraform provision DynamoDB, S3,
> and Secrets Manager only; the SQS topology below is historical. The deployed
> AWS environment (`ap-south-1`) holds the seeded demo dataset: 12 verified
> NGOs, 19 volunteer profiles, 39 inventory rows, 7 relief requests, and 4
> user rows with the documented demo accounts (counts can change with use).
> The demo seed is `infra/scripts/seed-aws-demo-data.sh`; live environment
> details are in [aws-setup.md](./aws-setup.md).

## 1. DynamoDB tables (`warmthos-*`; local `infra/localstack/init-aws.sh`;
AWS `infra/terraform/dynamodb.tf`; env `DDB_*` / `DDB_*_TABLE` overrides)

### `warmthos-users` (`DDB_USERS_TABLE`)
- **PK `userId`** (`usr_<uuid>`); GSI **`email-index`** HASH `email`.
- Fields: `userId`, `email`, `name`, `role` (`CITIZEN|NGO|VOLUNTEER|ADMIN`),
  `phone`, `region`, `ngoIds[]`, `passwordHash`, `preferences`
  `{ inApp }`, `createdAt`, `updatedAt`. (AWS mode: Cognito owns
  credentials; profile synced; `passwordHash` not used.)

### `warmthos-ngos` (`DDB_NGOS_TABLE`)
- **PK `ngoId`** (`ngo_<uuid>`); GSI **`region-status-index`** HASH `region`
  RANGE `verificationStatus`.
- Fields: `ngoId`, `ownerUserId`, `name`, `region`, `latitude`, `longitude`,
  `coverageRadiusKm`, `categories[]`, `address`, `contactEmail`,
  `contactPhone`, `documents[]` `{ key, fileName, uploadedAt }`,
  `verificationStatus` `PENDING|VERIFIED|REJECTED`, `verifiedBy`,
  `verifiedAt`, `rejectionReason`, `createdAt`, `updatedAt`.
- `listByStatus` uses paginated scan + filter on `verificationStatus`
  (region-status-index cannot be queried on `verificationStatus` alone
  without `region` HASH); `findNearbyNgos` scans verified + in-memory
  filter + Haversine + `distanceKm` + radius; production volume would
  warrant a `verificationStatus-index`.

### `warmthos-volunteers` (`DDB_VOLUNTEERS_TABLE`)
- **PK `volunteerId`** (`vol_<userId>`); GSI **`region-availability-index`**
  HASH `region` RANGE `availability`.
- Fields: `volunteerId`, `userId`, `name`, `region`, `latitude`, `longitude`,
  `skills[]`, `vehicle`, `availability` `AVAILABLE|BUSY|OFFLINE`,
  `reservedForRequestId`, `reservationId`, `reservedAt`, `createdAt`,
  `updatedAt`.
- `reserveForRequest(volunteerId, requestId, reservationId)` conditionally sets
  the three reservation fields only when `availability=AVAILABLE` and
  `reservedForRequestId` is absent; `releaseReservation(volunteerId,
  reservationId)` removes them only when `reservationId` matches.
- `listByRegionAvailability(region, availability)` queries GSI with
  `ExpressionAttributeNames` `#region`, `#availability` (DynamoDB reserved
  keyword `region`; `availability` aliased too).

### `warmthos-relief-requests` (`DDB_REQUESTS_TABLE`)
- **PK `requestId`** (`req_<uuid>`); GSIs **`citizenId-createdAt-index`**
  HASH `citizenId` RANGE `createdAt`; **`region-status-index`** HASH
  `region` RANGE `status`; **`status-priority-index`** HASH `status` RANGE
  `priorityScore` (N).
- Fields: `requestId`, `citizenId`, `citizenName`, `citizenEmail`, `region`,
  `assistanceType`, `quantity`, `urgency`, `description`, `photos[]`, S3
  photo keys; `latitude`, `longitude`, `status`, `priorityScore`,
  `aiRecommendation`, `assignmentId`, `ngoId`, `volunteerId`, `openToken`,
  `openedBy`, `openedAt`, `claimedBy`, `claimedAt`, `createdAt`, `updatedAt`,
  `rejectionReason`, `rejectedBy`, `rejectedAt`.
- **Blanket Run fields:** opening a `PENDING_APPROVAL` request reserves stock
  and sets `status=OPEN_FOR_CLAIM`, `ngoId`, `openedBy`, `openedAt`, and
  `openToken`. Claim matches the open token, moves to `ASSIGNED`, and records
  `assignmentId`, `volunteerId`, `claimedBy`, `claimedAt`. Withdraw moves back
  to `PENDING_APPROVAL` and clears those open/claim fields. All transitions
  preserve `priorityScore` so the `status-priority-index` remains writable;

**`aiRecommendation`** `{ status, assistanceType, urgency, priorityScore,
reasoning, candidateVolunteers[], rankedNgoIds[], model, analyzedAt,
approvedBy, approvedNgoId, approvedVolunteerId, approvedAt }`.
**Ranked NGO entries** (`warmthos-recommendations`, per request+NGO):
`requestId`, `ngoId`, `distanceKm`, `reasoning`, `status`
`PENDING_APPROVAL|ACCEPTED|REJECTED…`, `ngoName`, `createdAt`, etc.

### `warmthos-recommendations` (`DDB_RECOMMENDATIONS_TABLE`)
- **PK `requestId`, SK `ngoId`.** GSIs per `recommendationRepository`;
  `listByNgoStatus`. Summary on request duplicated in `aiRecommendation`.

### `warmthos-inventory` (`DDB_INVENTORY_TABLE`)
- **PK `ngoId`, SK `category`.** Categories `BLANKETS`, `CLOTHES`, `FOOD`,
  `MEDICINES`, `SHELTER`.
- Fields: `ngoId`, `category`, `region`, `availableQuantity`,
  `reservedQuantity`, `createdAt`, `updatedAt`.
- **Invariants:** `availableQuantity >= 0`, `reservedQuantity >= 0`;
  reserve requires `availableQuantity >= :q`; `available + reserved`
  accounting; release/fulfill only when `reservedQuantity >= :q`. **Atomic
  reservation** via conditional `UpdateCommand`; oversell rejected; stock
  history in `warmthos-inventory-history`. Cache invalidation `inventory:
  summary:*`; regional summary `{ region, category, totals, items }`;
  low-stock `availableQuantity <= LOW_INVENTORY_THRESHOLD` (5).

### `warmthos-inventory-history` (`DDB_INVENTORY_HISTORY_TABLE`)
- **PK `historyId`**; append-only. Fields: `historyId`, `ngoId`, `category`,
  `action` (`RESERVE`, `RELEASE`, `FULFILL`, `RESTOCK`, …), `quantity`,
  `beforeAvailable`, `afterAvailable`, `actorId`, `requestId`, `assignmentId`,
  `region`, `createdAt`. (`RESERVE` / `RELEASE` / `FULFILL` written by repo;
  `RESTOCK` by `inventoryService.upsert`, which supports `mode: ADD` to
  increment or `mode: SET` to overwrite `availableQuantity`.)

### `warmthos-assignments` (`DDB_ASSIGNMENTS_TABLE`)
- **PK `assignmentId`** (`asg_<uuid>`); GSIs **`volunteerId-status-index`**
  HASH `volunteerId` RANGE `status`; **`status-createdAt-index`** HASH
  `status` RANGE `createdAt`. (Regional/NGO listing filters in memory.)
- Fields: `assignmentId`, `requestId`, `ngoId`, `volunteerId`,
  `volunteerName`, `category`, `quantity`, `pickup {name,latitude,longitude}`,
  `dropoff {name,latitude,longitude}`, `distanceKm`, `status`,
  `volunteerReservationId`, `proofKeys[]`,
  `events[] { status, at }`, `createdAt`, `updatedAt`, `deliveredAt`,
  `escalatedAt`, `expiredAt`, etc.
- **Assignment status:** `ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED`;
  `CANCELLED` from any active; `DELIVERED` / `CANCELLED` terminal. Both terminal
  transitions release `volunteerReservationId` from the volunteer profile.
- **Stock lifecycle:** reserve at approval or open-for-claim; `CANCELLED` →
  `release`; `DELIVERED` → `fulfill`; withdraw from `OPEN_FOR_CLAIM` →
  `release`, restoring the open bundle if release fails. `availableQuantity`
  unchanged at `DELIVERED` (reservation converted); verified by `e2e-test` and
  `e2e-blanket-run`.
-   `checkExpiredAssignments` scans **`ASSIGNED`** assignments older than
  `UNCLAIMED_ASSIGNMENT_MINUTES` (default 30) (`UNCLAIMED_ASSIGNMENT_MINUTES`;
  only assignments still in `ASSIGNED`, not `PICKED_UP` / `IN_TRANSIT`);
  emits `EXPIRED_ASSIGNMENT` to `admins`; does not auto-cancel. Result
  `{ checked, escalated, maxAgeMinutes, assignments }`.

### `warmthos-audit-logs` (`DDB_AUDIT_LOGS_TABLE`; Admin/Audit)
- **PK `auditId`** (`aud_<uuid>`); GSIs `actorId-createdAt-index`,
  `entityId-createdAt-index`. **Immutable** — `PutCommand` condition
  `attribute_not_exists(auditId)`; no update/delete APIs.
- Fields: `auditId`, `createdAt`, `actorId`, `actorRole`, `action`,
  `entityType`, `entityId`, per-action extras, `correlationId`.
- Actions emitted incl. `NGO_VERIFICATION`, `NGO_DOCUMENT_VIEW`,
  `REQUEST_APPROVED`, `REQUEST_AUTO_ASSIGNED`, `REQUEST_AUTO_ASSIGN_FAILED`,
  `REQUEST_REJECTED`, `REQUEST_OPENED_FOR_CLAIM`, `REQUEST_OPEN_CLAIM_WITHDRAWN`,
  `REQUEST_CLAIMED`, `AUDIT_EXPORT`, `PENDING_REQUEST_SLA_CHECK`,
  `PENDING_REQUEST_SLA`; exports JSON + CSV.
- GSI `region-status-index` provisioned; matching uses it per docs;
  `entityId-createdAt-index` provisioned but no repo query yet.

### `warmthos-notifications` (`DDB_NOTIFICATIONS_TABLE`)
- **PK `recipientId`, SK `notificationId`** (`ntf_<uuid>`).
- Fields: `notificationId`, `recipientId`, `recipientRole`, `event`,
  `title`, `message`, `requestId`, `assignmentId`, `channel` `IN_APP`,
  `channels`, `read`, `readAt`, `createdAt`.
- **Listing:** per recipient ids incl. `userId`, `ngoIds`, `vol_<userId>`,
  `admins`; `listForRecipient` paginated; **newest-first by `createdAt`**;
  `limit=50`; `list()` merges recipients + re-sorts + applies final
  `limit`; `markRead`.
- Notification kinds per [api.md](./api.md); per-user `inApp` preference
  on `warmthos-users.preferences` + `NOTIFICATION_EVENT_ROUTING`
  per-event `inApp` routing applied at dispatch.

### `warmthos-processed-events` (`DDB_PROCESSED_EVENTS_TABLE`)
- **PK `eventId`.** `eventId` derivation `body.eventId ||
  body.idempotencyKey || (requestId ? event:requestId:recipientId :
  messageId)`. Conditional put `attribute_not_exists(eventId)`; `processedAt`;
  `expiresAt` epoch (DynamoDB TTL enabled, `PROCESSED_EVENT_TTL_SEC`, default
  7 days). `DUPLICATE` events skipped; SQS message deleted when `DUPLICATE`
  returned; failed claimed events are released for retry. Scheduled checks set
  windowed `eventId`s so runs within a window dedupe while later windows
  re-alert (see [workflow.md](./workflow.md) §5).

## 2. Request statuses

`SUBMITTED`, `PENDING_APPROVAL`, `OPEN_FOR_CLAIM`, `ASSIGNED`, `IN_TRANSIT`,
`DELIVERED`, `CANCELLED`, `REJECTED`; matching accepts `AI_ANALYZED`.
Blanket Run risk uses progress-event timestamps (`events[].at`, not proof
uploads or `updatedAt`) for at-risk suggestions; board stale thresholds come
from `LIVE_BOARD_STALE_MINUTES` (15) and `UNCLAIMED_ASSIGNMENT_MINUTES` (30). Assistance
categories `BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`. Urgency
`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`. Roles `CITIZEN`, `NGO`, `VOLUNTEER`,
`ADMIN`. NGO `PENDING`, `VERIFIED`, `REJECTED`. Assignment `ASSIGNED`,
`PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`.

## 3. S3 bucket

One private bucket `warmthos-storage` (`S3_BUCKET`); object types are isolated by key prefix:

| Prefix | Contents |
|---|---|
| `relief-attachments/` | Citizen request photos; presigned PUT; key `relief-attachments/<requestId>/<ts>-<name>`; `photos[] { key, fileName, uploadedAt }` records key at presigned-URL creation; CORS |
| `ngo-documents/` | NGO verification documents; presigned PUT; `ngo-documents/<ngoId>/<ts>-<name>`; admin presigned GET scoped to `ngo-documents/<ngoId>/` |
| `delivery-proofs/` | Delivery proof photos; presigned PUT; key `delivery-proofs/<assignmentId>/<ts>-<name>`; `proofKeys[]` appended when proof URL is created |
| `audit-reports/` | Audit exports; `audit-reports/<date>/audit-<id>.json` / `.csv`; presigned GET; immutable logs in DynamoDB, exports reproducible |

- **Presigned URLs** `S3_PRESIGN_EXPIRES_SEC` / `PRESIGN_EXPIRES_SEC`
  (default 900); `S3_PUBLIC_ENDPOINT` for local URL rewriting
  (`http://localhost:4566`); `S3Client.forcePathStyle` local.
- **S3 client checksum note:** `requestChecksumCalculation:
  'WHEN_REQUIRED'` set on services to prevent SDK from injecting
  `x-amz-checksum-crc32=<crc32-of-empty>` into presigned PUTs (see
  [remaining-work.md](./remaining-work.md) + git history `3a45b51`).
- `photos`/`documents`/`proofKeys` store keys; downloads via presigned
  URLs. Bucket public access should remain blocked; bucket policies + CORS
  scoped; KMS encryption in production (not forced by baseline Terraform).

## 4. SQS topology

**Queues** (+ DLQ per queue; `maxReceiveCount=3`; `SQS_VISIBILITY_TIMEOUT_SEC`
/ `SQS_MAX_RECEIVE_COUNT`):

| Queue | Producers | Consumers | Body |
|---|---|---|---|
| `warmthos-ai-analysis-queue` | Relief Core `AI_ANALYSIS_REQUESTED`, request created | Workflow Runner (`local` poller or `stepfunctions` SQS→StartExecution bridge on ECS) | `{ type:'AI_ANALYSIS_REQUESTED', requestId }` |
| `warmthos-notifications-queue` | Relief Core `NOTIFICATION` (incl. `REQUEST_APPROVED` from `approvalService`), Admin `NOTIFICATION`, scheduled checks | Notification service | `{ type, event, recipientId, recipientRole, requestId?, assignmentId?, message, … }` |
| `warmthos-workflow-events-queue` | Relief Core `WORKFLOW_EVENT`, approval `REQUEST_APPROVED`, Step Functions `HumanApproval`, scheduled | Admin-audit / Step Functions `waitForTaskToken`, consumers per config | `{ type:'WORKFLOW_EVENT', event, requestId, … }`, `HUMAN_APPROVAL_REQUIRED` `{ requestId, taskToken, recommendation, inventory }` |

**DLQs:** `warmthos-ai-analysis-dlq`, `warmthos-notifications-dlq`,
`warmthos-workflow-dlq` (terraform `warmthos-workflow-events-dlq` local
`warmthos-workflow-events-dlq`); CloudWatch `dlq_messages` alarm; `CHECK_DLQ`
E2E; redrive `maxReceiveCount=3`. `warmthos-ai-analysis-queue` AI job
`AI analysis job`; Notification `maxReceiveCount=3`, `VisibilityTimeout`,
retries.

## 5. DynamoDB local + AWS parity

- `infra/localstack/init-aws.sh` creates tables + GSIs + buckets + queues +
  DLQs + SNS + (Step Functions in LocalStack where supported); env points
  `AWS_ENDPOINT_URL=http://localstack:4566` inside Docker /
  `http://localhost:4566` outside; `AWS_ACCESS_KEY_ID=test`,
  `AWS_SECRET_ACCESS_KEY=test`; region `AWS_REGION`. LocalStack data volume
  `localstack-data`; Redis `redis-data`.
- **Redis** (`warmthos-*` `REDIS_KEY_PREFIX`): inventory summary cache,
  rate limiting; not source of truth; `RELIEF_CACHE_TTL_SEC`.
- **Terraform** `infra/terraform/dynamodb.tf`, `main.tf`, `variables.tf`;
  project name `warmthos`, `environment`, tables `warmthos-*`; on-demand
  billing; SSE (AWS-managed) + PITR enabled on all tables; TTL on
  `warmthos-processed-events`; S3 public access blocked / SSE / versioning;
  S3 `force_destroy` in baseline (not production-safe); KMS customer-managed
  keys / WAF hardening **remaining**.
