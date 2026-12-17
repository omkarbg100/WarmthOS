# Testing

## Strategy

- **Unit + integration per service** (offline; no real AWS; no live LLM):
  Node `node --test tests/*.test.js` per backend service; Python `pytest
  -q`. Mocked DynamoDB / S3 / SQS / Step Functions; fake service
  clients; HTTP app tests; AI `mock`. **Regression tests** for known bugs
  (see [remaining-work.md](./remaining-work.md)).
- **Frontend:** production `npm run build`; no automated unit/E2E frontend
  suite in repo; **full-stack E2E** `infra/scripts/*` against live
  LocalStack + services. **CI** `.github/workflows/deploy.yml` runs all
  service tests + frontend build; `deployment_docker.yml` smoke.
- **Local runtime verification:** `docker compose up -d --build`; health;
  `e2e-local`; `e2e-test`; DLQ checks; scheduled checks; DLQ scans.
- **Lint / typecheck:** none configured at repo root (no ESLint / Prettier
  / `tsc`; Python no mypy/ruff config); run service tests + build. (If
  unavailable, ask operator for lint command.)

## Commands

```bash
# Backend (each dir; npm ci once)
cd backend/gateway              && npm test
cd backend/services/auth        && npm test
cd backend/services/relief-core && npm test
cd backend/services/admin-audit && npm test
cd backend/services/notification&& npm test
cd backend/services/workflow-runner && npm test
cd backend/services/ai-agent    && python -m pytest -q   # or pytest -q
# Frontend
cd frontend && npm run build

# E2E local full stack
node infra/scripts/e2e-local.mjs
node infra/scripts/e2e-test.mjs

# E2E + DLQ + S3 + audit + export, local
CHECK_DLQ=1 BASE_URL=http://localhost:3000/api \
  AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_REGION=us-east-1 \
  AWS_ENDPOINT_URL=http://localhost:4566 \
  SQS_AI_ANALYSIS_DLQ_URL=http://localhost:4566/000000000000/warmthos-ai-analysis-dlq \
  SQS_NOTIFICATIONS_DLQ_URL=http://localhost:4566/000000000000/warmthos-notifications-dlq \
  SQS_WORKFLOW_EVENTS_DLQ_URL=http://localhost:4566/000000000000/warmthos-workflow-events-dlq \
  node infra/scripts/e2e-test.mjs
```

**CI test list** mirrors above. **AWS smoke:** `infra/scripts/e2e-test.mjs`
`BASE_URL=<ALB/api>`, real tokens via Cognito, `CHECK_DLQ`, real
`SQS_*_DLQ_URL`, `AWS_ENDPOINT_URL` unset, `CHECK_DLQ` queues incl.
`SQS_AI_ANALYSIS_QUEUE_DLQ_URL`, `SQS_NOTIFICATIONS_QUEUE_DLQ_URL`,
`SQS_WORKFLOW_EVENTS_QUEUE_DLQ_URL`, `SQS_WORKFLOW_EVENTS_DLQ_URL`
aliases; `AWS_REGION`; run `infra/scripts/e2e-test.mjs`. `e2e-local`
is local-JWT LocalStack.

## What each suite verifies

### Gateway (`backend/gateway/tests/gateway.test.js`)
- `/health`; `/api/health/services`
- JWT accept/reject; local JWT; Cognito path when configured; `Bearer`
- **Client header stripping** `x-user-*`, `x-ngo-ids`, `x-internal-secret`,
  `x-correlation-id` injection; verified identity injection; `x-*`
  propagation; correlation
- **Rate limiting** `429`, in-memory/Redis path
- **Routing** `/api/auth`, `/api/relief`, `/api/ai`, `/api/admin`,
  `/api/notifications`, public register/login, `x-*`; `proxyWithHeader`
- `404`; `helmet`; CORS; safe error envelope

### Auth (`backend/services/auth/tests/auth.test.js` +
`repositories.test.js`, 7 tests total)
- Password hashing round-trip; reject bad password
- Haversine distance + guard
- Register schema rejects weak input; roles; email; name; region; `ngoIds`
- HTTP `/health`, register, identity guard, internal secret, `/api/auth/*`,
  NGO, volunteer, `PATCH`, profile preferences, verify, nearby; `EMAIL_EXISTS`
- JWT local sign/verify; `sub`; `role`; `ngoIds`
- NGO `PENDING → VERIFIED`, `REJECTED`, `rejectionReason`, `verifiedAt`,
  `verifiedBy`; doc keys scoping; owner-only; documents
- Volunteer `AVAILABLE|BUSY|OFFLINE`; `vol_<userId>`; `region`
- `findNearbyNgos` category + distance + `VERIFIED`; `distanceKm`; sort;
  `radiusKm`
- **Repository regressions:** `listByRegionAvailability` uses
  `ExpressionAttributeNames` `#region` / `#availability`, correct GSI +
  key condition + values; NGO `listByStatus` paginated scan + `verificationStatus`
  filter; `scanAll`; `listByStatus('')`

### Relief Core (`backend/services/relief-core/tests/reliefCore.test.js`)
- Geo helpers; Haversine; `locate`; optional Amazon Location fallback
- `createRequestSchema` + commitment/citizen fields; `quantity`; `region`;
  `assistanceType`; `urgency`; `description`; coords; `UPLOAD`;
  `inventoryUpsertSchema`; `approvalSchema`
- `/health`; create request; summary; `POST /internal/relief/approve`
  secret; `PENDING_APPROVAL`; `AI recommendation`
- `REQUEST_SUBMITTED` + `AI_ANALYSIS_REQUESTED` published
- **Assignment lifecycle:** `ASSIGNED→PICKED_UP→IN_TRANSIT→DELIVERED`;
  `CANCELLED`; reservation release on cancel; fulfill on delivery;
  `proofKeys`; `events`; invalid transition; volunteer scope; pickup/dropoff
- **Conditional reservation:** insufficient stock rejected atomically;
  `ConditionalCheckFailedException`; concurrent reservation; no oversell;
  release/fulfill; `RESERVE`/`RELEASE`/`FULFILL` history; `restock`
- **Matching validation:** NGO verified; stock; distance/`within_coverage`;
  eligibility; volunteer availability; `request_eligible`; `ngo_exists`;
  `ngo_verified`; `inventory_sufficient`; `region`
- **Scheduled checks:** `checkLowInventory` `LOW_INVENTORY`;
  `checkExpiredAssignments` `EXPIRED_ASSIGNMENT`; `checkPendingSla` admin
  test; `LOW_INVENTORY_THRESHOLD`; `UNCLAIMED_ASSIGNMENT_MINUTES`
- Regional inventory; `regionalSummary`; cache invalidation; `upsert`
  `RESTOCK`; category `BLANKETS/CLOTHES/FOOD/MEDICINES/SHELTER`

### AI Agent (`backend/services/ai-agent/tests/test_ai_agent.py`, 4)
- `/health`; `403` invalid secret; `POST /api/ai/analyze-request`
- `Recommendation` strict output; `requestId`; `assistanceType`; `urgency`;
  `priorityScore` range; `reasoning`; `rankedNgos`; `candidateVolunteers`;
  `model`
- `build_recommendation` deterministic; classification fields; priority
  scoring (`URGENCY_BASE`, `qty_bonus`, cap); NGO sort `distanceKm`;
  volunteers; reasoning; `mock-deterministic`
- Monkeypatched tools; `AI_MODE=mock`. **Bedrock branch not tested
  offline.** Assistant tested? `assistant()` unit not in suite; verify
  manually `POST /api/ai/assistant` `mock`.
- Schema `AssistantResponse`. `RequestNotFound` 404. `Pydantic` validation.

### Admin / Audit (`backend/services/admin-audit/tests/adminAudit.test.js`)
- `/health`; RBAC `ADMIN` + authorized `NGO`; `ADMIN`-only;
  `assertNgoScope`; `assertNgoRecommendationScope`; `FORBIDDEN`; `identity`
- NGO verification `VERIFIED`/`REJECTED` + reason; `rejectionReason`;
  docs `ngoDocumentDownloadUrl` key scoping; `NGO_DOCUMENT_VIEW`
- Pending NGOs; `pendingRecommendations`; NGO scope filter
- **Approve** re-validate + reserve + assign; `matching`; `inventory`;
  `assignment`; `422`; `INSUFFICIENT_STOCK`; audit `REQUEST_APPROVED`;
  notify `REQUEST_APPROVED`; `actorId`; with `taskToken` **`SendTaskSuccess`
  only** (+ output `requestId`, `approved`, `ngoId`, `volunteerId`) and no
  inline relief approve (exactly-once); server-stored token resolution;
  `422 VALIDATION_FAILED` `details` propagation
- **Reject** `REQUEST_REJECTED`; `reason`; audit; notify; **`SendTaskFailure`**
  (`error="Rejected"`, `cause`); request `REJECTED`
- **Audit immutability** `auditRepo.log` `attribute_not_exists`; append
  only; no update/delete; `auditId`; ordering; `limit`
- **Export** immutable JSON + CSV; S3 `PutObject`; presigned `downloads`;
  `jsonKey`, `csvKey`, `downloadUrl`; `AUDIT_EXPORT`; `toCsv`; empty;
  quoting; nested JSON; union columns
- **Scheduled** `checkPendingSla` `PENDING_REQUEST_SLA`; `PENDING_REQUEST_SLA_CHECK`;
  `slaMinutes`; `checked`; `breached`
- `overview` rich KPIs (status counts, `pendingNgos`, `verifiedNgos`,
  `lowStockCount`, `inventoryTotals`, `regionalDeficits`, `recent*`)

### Notification (`tests/notification.test.js` +
`tests/notificationRepository.test.js`)
- `/health`; internal `x-internal-secret`; `POST /internal/publish` `202`
- **Idempotency** `claim` `attribute_not_exists(eventId)`; `DUPLICATE`;
  `eventId`; `processed_events`
- **In-app** `create`, `list`, `markRead`, recipient merge `ngoIds`,
  `vol_`, `admins`, sorted `createdAt`; `NOTIFICATION` shape
- **SQS** `ReceiveMessage`, `DeleteMessage`, `pollOnce`, `start/stop`;
  retry on thrown; `DUPLICATE` deleted; DLQ externally `maxReceiveCount=3`
- **Preferences + event routing** `{ inApp }` safe flag; `inApp` default
  `true`; `setPreferences`; `POST /preferences`; auth profile `PATCH`;
  `in_app` alias in auth profile; notification accepts `in_app`;
  `NOTIFICATION_EVENT_ROUTING` `inApp`, `[]`, `false`, `true`, object
  overrides; `DEFAULT`, `*`, `default`.
- **Repository regression:** `listForRecipient` paginated; `createdAt`
  newest-first; `limit`; `Limit` not server-side; `ScanIndexForward`
  not used; `ExclusiveStartKey`.
- Event types accepted + emitted.

### Workflow Runner
- `/health`; local poller; `pollOnce`; `processMessage`; `requestId`
  required; AI `POST /api/ai/analyze-request`; relief `POST
  /internal/relief/recommendations`; delete on success; retry on failure;
  `x-internal-secret`; `SQS_*`; `APP_ENV=local`; disabled AWS; stats.
- Admin `SendTaskSuccess` / `SendTaskFailure` in Admin tests.
- `sqs-to-stepfunctions.mjs` `processMessage` `StartExecution` +
  `DeleteMessage`; `workflowInput`; `name` sanitization; `eventId`; shape;
  **not run in default local stack**; LocalStack real Step Functions test
  remaining.

### Infrastructure / E2E (`infra/scripts/`)

**`e2e-local.mjs`** — register CITIZEN/NGO/VOLUNTEER/ADMIN; NGO register;
volunteer; admin verify; NGO inventory `BLANKETS=50`; citizen request
`BLANKETS` `quantity=2` `HIGH` `Delhi`; workflow `PENDING_APPROVAL`;
`priorityScore`; `rankedNgoIds`; admin approve `ngoId`,`volunteerId`;
assignment; `PICKED_UP`,`IN_TRANSIT`,`DELIVERED`; request `DELIVERED`;
notifications; `E2E PASSED`. Locally re-run; **DLQ checks** separately.

**`e2e-test.mjs`** (run locally; AWS smoke supported):

1. Register citizen/NGO/volunteer/admin; Cognito or local; NGO doc
   presigned S3 `PUT` + verify; NGO register + admin verify; inventory.
2. Citizen request + **S3 photo** presigned `PUT`; photo key.
3. Wait `PENDING_APPROVAL`; `Recommendation`; `classification/priority`;
   `model`; `reasoning`; `rankedNgoIds`.
4. Admin approval + matching + inventory reservation (`reservedQuantity`
   +2); assignment.
5. Volunteer `PICKED_UP`, `IN_TRANSIT`; **S3 proof** presigned `PUT`;
   `proofKeys`; `DELIVERED`.
6. Final request `DELIVERED`; inventory fulfill; **notifications**;
   `REQUEST_SUBMITTED`, `AI_ANALYSIS_COMPLETED`, `REQUEST_APPROVED`,
   `ASSIGNMENT_CREATED`, `DELIVERY_COMPLETED`; `NGO_VERIFICATION`;
   **audit** `NGO_VERIFICATION`, `REQUEST_APPROVED`; immutable; **export
   JSON + CSV**.
   - Notification check **polls up to 15 s**; throws after; event list.
7. **DLQ checks** `CHECK_DLQ=1`; `SQS_*_DLQ_URL`; `SQS_*_QUEUE_DLQ_URL`
   aliases; inspect `ApproximateNumberOfMessages`; `DLQ empty`. Locally
   also check main queues; `warmthos-*-dlq`.
- Cleanup test data; reset `docker compose down -v`.

## Bugs found + fixed during verification (session)

1. `volunteerRepository.listByRegionAvailability` reserved keyword
   `region`; `ExpressionAttributeNames`. Commit `0d2737d`. Regression test.
2. `ngoRepository.listByStatus` wrong GSI + missing HASH key; paginated
   scan + filter. Commit `0d2737d`. Regression test. (These broke local
   E2E at admin approval `422 VALIDATION_FAILED`; matching
   `volunteer_available`, `findEligibleNgos`, `findNearbyNgos`.)
3. S3 presigned PUT checksum injection; `requestChecksumCalculation:
   'WHEN_REQUIRED'`. Commit `3a45b51`. Found by `e2e-test`. S3 proof +
   attachments + NGO docs + admin export paths.
4. Notification `listForRecipient` arbitrary `Limit=50` on UUID sort key;
   paginate + `createdAt` newest-first + `limit`. Commit `3a45b51`.
   Regression test.
5. `e2e-test` flaky notification wait; polling. Commit `3a45b51`.
6. `e2e-local` initially failed before fixes; re-run passes.

## Verification log (this session, local `APP_ENV=local`, `AI_MODE=mock`,
LocalStack + Redis + Docker Compose)

- **All service unit + integration tests:** 24 Node `node --test` + 4
  Python `pytest`, 0 failures; frontend `vite build` success (chunk-size
  warning only); re-run after each fix.
- **Runtime:** all 10 containers healthy; `GET /health`; `GET
  /api/health/services` all `UP`; `GET /api/health/services`; frontend
  200; AI `aiMode=mock`.
- **E2E `e2e-local`:** `E2E PASSED`; `E2E FAILED` before fixes; re-run
  pass.
- **E2E `e2e-test`:** `E2E PASSED` incl. S3 + audit + export + DLQ; run
  repeatedly; final `CHECK_DLQ=1` `DLQ empty` ×3.
- **Scheduled checks:** `POST /internal/admin/checks/pending-sla`;
  `POST /internal/relief/checks/low-inventory`;
  `POST /internal/relief/checks/expired-assignments`.
- **AI assistant:** `POST /api/ai/assistant` returns grounded mock.
- **Frontend rebuild.** **Containers rebuilt** `auth`, `relief-core`,
  `admin-audit`, `notification`. **Commits** `0d2737d`, `3a45b51`.
- **Not tested:** real AWS (`APP_ENV=aws`, Cognito, Bedrock, Step
  Functions, EventBridge, Amazon Location, ECS, Terraform
  apply); `AI_MODE=bedrock`; `docker compose -f …aws.yml`; LocalStack
  Step Functions ASL execution; SQS→StepFunctions worker; frontend
  browser automation; concurrency at scale; >50 notifications slicing
  beyond repo test; terraform `validate` (if CLI unavailable); lint.
