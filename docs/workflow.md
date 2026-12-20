# Workflow Orchestration

> **Current runtime note:** AI analysis and notifications are dispatched
> in-process by `backend/api`. The deployed AWS stack runs only
> `warmthos-api` and `warmthos-ai-agent` on ECS Fargate behind a
> CloudFront-restricted ALB, with Cloud Map private DNS for internal calls and
> CloudFront/WAF for the SPA; no workflow-runner ECS service, Step Functions
> state machine, SQS queue, or EventBridge rule is deployed. The Step
> Functions, SQS, EventBridge, and workflow-runner details below are
> historical design notes. Current architecture:
> [architecture.md](./architecture.md); deployed environment:
> [aws-setup.md](./aws-setup.md).

## 1. Two runtime modes

- **Local (`APP_ENV=local`):** in-process **Workflow Runner**
  (`backend/services/workflow-runner`, port `3006`) consumes
  `warmthos-ai-analysis-queue`. It runs a lighter local workflow; human
  approval stays in Admin/Audit; requests wait in `PENDING_APPROVAL`; local
  E2E verifies the full lifecycle. Docker Compose runs `workflow-runner`;
  `docker-compose.aws.yml` disables it (`profiles: [local-only]`).
- **AWS (`APP_ENV=aws`):** the `workflow-runner` ECS service runs in
  `WORKFLOW_TRIGGER_MODE=stepfunctions` and starts one **AWS Step Functions**
  execution per `warmthos-ai-analysis-queue` message
  (`infra/step-functions/relief-workflow.asl.json`, Terraform
  `aws_sfn_state_machine.relief`, `STEP_FUNCTIONS_RELIEF_ARN`). (In
  `docker-compose.aws.yml` the local runner container stays disabled; ECS
  runs the bridge.) Human
  approval uses `.waitForTaskToken`; **EventBridge** scheduled checks;
  SQS + DLQ. `workflow-runner` logs and exits polling in AWS mode.

## 2. Entry points

Relief Core `requestService.createRequest`:

```text
POST /api/relief/requests
  → DynamoDB SUBMITTED
  → SQS warmthos-ai-analysis-queue   { type:AI_ANALYSIS_REQUESTED, requestId }
  → SQS warmthos-notifications-queue REQUEST_SUBMITTED
```

What picks up `warmthos-ai-analysis-queue`?

- **Local:** Workflow Runner `pollOnce` (in-process AI analysis +
  recommendation; no Step Functions).
- **AWS:** the **`workflow-runner` ECS service** runs with
  `WORKFLOW_TRIGGER_MODE=stepfunctions`. It consumes the queue and calls
  `StartExecution` once per message with the ASL input
  (`requestId`, `reliefBaseUrl`, `aiBaseUrl`, `workflowEventsQueueUrl`,
  `notificationsQueueUrl`, `internalSecret`, `connectionArn`, `triggeredBy`).
  Terraform grants the task role `sqs:Receive/Delete/ChangeVisibility` +
  `states:StartExecution`; CI builds and force-deploys the image.
  `infra/scripts/sqs-to-stepfunctions.mjs` remains the standalone reference
  implementation for LocalStack/manual use.

## 3. Step Functions state machine (`relief-workflow.asl.json`)

```text
ValidateRequest → AIAnalysis → CheckInventory → HumanApproval
                → AssignResources → END
                (any Catch on ValidateRequest / AIAnalysis / CheckInventory /
                 HumanApproval / AssignResources → NotifyFailure → END)
```

> There is deliberately **no separate `SendNotification` state**:
> `approvalService.approve` (invoked by `AssignResources`) is the single
> source of the `REQUEST_APPROVED` notification, so it is not duplicated.

### `ValidateRequest`
`POST $.reliefBaseUrl/internal/relief/validate-request`
`{ requestId }`, `x-internal-secret`, `x-amz...` connection
(`ConnectionArn`, `arn:aws:states:::http:invoke`); `ResultPath=$.validation`.
Retries 2, interval 2 s, backoff 2. **Note:** `valid` returned isn't gated
in ASL; downstream `AssignResources` re-validates. `validate-request`
requires request status `SUBMITTED`, which may conflict with
`recommendationService.apply` having set `PENDING_APPROVAL`; local
Workflow Runner doesn't run this state. (Relief `matchingValidation`
accepts `SUBMITTED | AI_ANALYZED | PENDING_APPROVAL`.)

### `AIAnalysis`
`POST $.aiBaseUrl/api/ai/analyze-request` `{ requestId }`;
`ResultPath=$.recommendation`. Retries 2 / 3 s. Strands + Bedrock or mock.
`Recommendation` strict JSON. **Fallback:** AI service itself returns
grounded deterministic on Bedrock failure; `Catch → NotifyFailure` only if
the HTTP call itself fails.

### `CheckInventory`
`POST $.reliefBaseUrl/internal/relief/check-inventory`
`{ requestId, recommendation }`. `recommendation` may be wrapped
(`Body`/`body`/`ResponseBody`, JSON string); output of Strands
`invoke_async` is passed; HTTP-invoke result wrapping per Step Functions.
`check-inventory` calls `recommendationService.apply` (stores recommendation;
request `PENDING_APPROVAL`; notifications) then checks any recommended
NGO has `availableQuantity >= quantity`. `ResultPath=$.inventory`.
Retries 2 / 2 s. **Note:** `inventorySufficient=false` doesn't gate
`HumanApproval` in ASL; humans see it; `AssignResources` re-validates +
rejects `422` / `SendTaskFailure`. Retries 2 / 3 s. `Recommendation`
`assistanceType` enum must match stored `assistanceType`.

### `HumanApproval` (`.waitForTaskToken`)
- Sends **SQS `warmthos-workflow-events-queue`** message:
  ```json
  { "type": "HUMAN_APPROVAL_REQUIRED", "requestId": "req_…",
    "taskToken": "…", "recommendation": {…}, "inventory": {…} }
  ```
- **admin-audit consumes that queue** (`lib/workflowConsumer.js`): it records
  the task token server-side (`POST /internal/relief/requests/:id/task-token`)
  and sends a `HUMAN_APPROVAL_REQUIRED` notification to admins. Admins never
  handle the raw token.
- `TimeoutSeconds=86400`, `HeartbeatSeconds=21600`; on timeout/failure the
  state `Catch`es to `NotifyFailure`. EventBridge
  `warmthos-pending-request-sla` still alerts admins about aging requests.
- **Approve (with token):** Admin `approve` resolves the stored token (or the
  one supplied) and only calls
  `SendTaskSuccess(taskToken, { requestId, approved:true, ngoId,
  volunteerId, volunteerName })`. It does **not** call relief approve — so
  inventory is not reserved twice. On callback error it sends
  `SendTaskFailure`.
- **Approve (no token):** direct/local path calls relief
  `/internal/relief/approve` inline (validation + reserve + assign + notify).
- **Reject:** calls relief `/internal/relief/reject`, then
  `SendTaskFailure(taskToken, { error: "Rejected", cause })` when a token is
  present. On `SendTaskSuccess`, `$.approval` = the output JSON.
- **Who can approve:** Admin or authorized NGO; `assertNgoScope`;
  `assertNgoRecommendationScope`.

### `AssignResources`
`POST $.reliefBaseUrl/internal/relief/approve`
`{ requestId, ngoId: $.approval.ngoId, volunteerId: $.approval.volunteerId,
volunteerName?, actorId: "step-functions" }`. This is the **single source of
truth** in AWS mode: full matching validation + inventory `reserve` +
`assignmentService.create` + `REQUEST_APPROVED` notification.
`409 INSUFFICIENT_STOCK` / `422 VALIDATION_FAILED` → `Catch → NotifyFailure`.
Retries 2 / 2 s. Exactly-once reservation relies on the admin token path
above only sending `SendTaskSuccess`.

### `NotifyFailure`
SQS notifications `{ event: "WORKFLOW_FAILED", requestId, message }`.
Catches `States.ALL`; `ResultPath=$.error`. `NotifyFailure` itself has no
`Catch`. Request status on failure isn't automatically `REJECTED`; admin
can `reject`. `RequestSubmitted` already sent; `AI_ANALYSIS_COMPLETED`
may or may not have fired.

## 4. Local Workflow Runner (detail)

```text
pollOnce():
  ReceiveMessage(warmthos-ai-analysis-queue, 5, 1s, visibility 60s)
  per message:
    body.requestId required
    POST ai-agent /api/ai/analyze-request { requestId }
    POST relief-core /internal/relief/recommendations <recommendation>
    DeleteMessage
  on error: log; leave message (retry); after maxReceiveCount=3 → DLQ
```

- `recommendationService.apply` sets `PENDING_APPROVAL`, stores
  recommendation + per-NGO ranked entries, publishes
  `AI_ANALYSIS_COMPLETED`, `NGO_RECOMMENDATION`.
- **`WORKFLOW_TRIGGER_MODE=stepfunctions`:** the same runner instead starts
  one Step Functions execution per message (`StartExecution`) and deletes the
  message. This is how `workflow-runner` runs on ECS in AWS.
- **Steps not run locally by Workflow Runner (local mode):** `ValidateRequest`,
  `CheckInventory`, `HumanApproval` `waitForTaskToken`, `AssignResources`,
  `NotifyFailure`, EventBridge (can be invoked manually). Human approval via
  Admin routes independently re-validates.
- **`infra/scripts/sqs-to-stepfunctions.mjs`:** receive `requestId`;
  `StartExecution(stateMachineArn, name, input)`; `DeleteMessage`. Input
  includes `reliefBaseUrl`, `aiBaseUrl`, `workflowEventsQueueUrl`,
  `notificationsQueueUrl`, `internalSecret`, `connectionArn`, `triggeredBy`.
- `POLL_INTERVAL_MS`; start/stop; `stats`. `GET /health` reports
  `local-poller` vs `stepfunctions-trigger`.

## 5. EventBridge scheduled checks

`infra/eventbridge/rules.json`; Terraform `aws_cloudwatch_event_rule.
scheduled_checks` + `aws_cloudwatch_event_api_destination` +
`aws_cloudwatch_event_connection.internal` + IAM; **EventBridge API
destinations** POST to ALB `/internal/*` with `x-internal-secret`; `input`
`{ check, service, path }`. Local: invoke endpoints manually; **LocalStack
EventBridge rules are not auto-loaded** by `infra/localstack/init-aws.sh`.

| Rule | Schedule | Target | Effect |
|---|---|---|---|
| `warmthos-pending-request-sla` | `rate(15 minutes)` | Admin `/internal/admin/checks/pending-sla` | Requests `PENDING_APPROVAL` older than `PENDING_REQUEST_SLA_MINUTES` (15); `PENDING_REQUEST_SLA` notifications to `admins`; `PENDING_REQUEST_SLA_CHECK` audit; returns `{checked,breached,slaMinutes,requests}`. |
| `warmthos-expired-assignment-check` | `rate(30 minutes)` | Relief `/internal/relief/checks/expired-assignments` | Assignments in `ASSIGNED`, `PICKED_UP`, or `IN_TRANSIT` older than `UNCLAIMED_ASSIGNMENT_MINUTES`; `EXPIRED_ASSIGNMENT` to `admins`; returns `{checked,escalated,maxAgeMinutes,assignments}`. No auto-cancel. |
| `warmthos-low-inventory-check` | `rate(6 hours)` | Relief `/internal/relief/checks/low-inventory` | `availableQuantity <= LOW_INVENTORY_THRESHOLD` (5); `LOW_INVENTORY` notifications; returns `{checked,alerts,threshold,items}`. |

**Scheduled-check idempotency (windowed).** Each scheduled check derives an
`eventId` that includes a time-window bucket, so repeat runs within the same
window are deduplicated while later windows can re-alert:

- `PENDING_REQUEST_SLA:<requestId>:<windowBucket>` — window
  `PENDING_REQUEST_SLA_ALERT_WINDOW_MINUTES` (default 60).
- `EXPIRED_ASSIGNMENT:<assignmentId>:<windowBucket>` — window
  `EXPIRED_ASSIGNMENT_ALERT_WINDOW_MINUTES` (default 60).
- `LOW_INVENTORY:<ngoId>:<category>:<windowBucket>` — window
  `LOW_INVENTORY_ALERT_WINDOW_MINUTES` (default 360).

`warmthos-processed-events` items carry an `expiresAt` epoch (TTL
`PROCESSED_EVENT_TTL_SEC`, default 7 days) and the table has DynamoDB TTL
enabled. Audit `PENDING_REQUEST_SLA_CHECK` is still appended per run (so you
can see each scan), while notifications remain windowed/deduplicated.

## 6. Request + assignment state machines

**Request:** `SUBMITTED → PENDING_APPROVAL → [OPEN_FOR_CLAIM →] ASSIGNED →
IN_TRANSIT → DELIVERED`; `REJECTED`, `CANCELLED`. `recommendationService.apply`
`PENDING_APPROVAL`. Admin/NGO `autoDispatchService.autoAssign` ranks eligible
NGOs/volunteers and retries atomic volunteer reservations; each attempt reuses
`approvalService.approve`. `approvalService.approve` reserves stock, atomically
reserves the volunteer, and moves the request `ASSIGNED` directly.
`blanketRunService.openForClaim` reserves stock once and moves
`PENDING_APPROVAL → OPEN_FOR_CLAIM` with an `openToken`.
`blanketRunService.withdraw` moves an open bundle back to `PENDING_APPROVAL`
and releases stock (restoring the open bundle if release fails).
`blanketRunService.claim` atomically reserves the volunteer and transitions
`OPEN_FOR_CLAIM → ASSIGNED` for an available volunteer with a profile, creates
the assignment, and releases both reservations on failure.
`assignmentService.updateStatus` `IN_TRANSIT`, `DELIVERED`; request
`PICKED_UP` on assignment does not sync request `PICKED_UP`.
**Assignment:** `ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED`;
`CANCELLED`. **Inventory:** reserve on direct approval or open-for-claim →
(release on `CANCELLED` or withdraw) / (fulfill on `DELIVERED`);
`availableQuantity` at `DELIVERED` unchanged (reservation converted);
`RESERVED` stock not restored to `available`. **Volunteer reservation:**
stored as `reservedForRequestId`, `reservationId`, `reservedAt`; assignment
stores `volunteerReservationId`; released on assignment failure, `DELIVERED`,
and `CANCELLED`, and cleared by conditional reservation token matching.

## 7. Idempotency, retries, failures

- SQS at-least-once; **Notification `warmthos-processed-events`
  idempotency**; **inventory conditional reservation**; `auditId`
  `attribute_not_exists`; request-level `assignmentId`. Exactly-once approval:
  the admin token path only sends `SendTaskSuccess`, so `AssignResources`
  reserves once; `AssignResources` `Retry` after a partial success is the one
  remaining at-least-once window to watch on real AWS. SQS DLQs; Step
  Functions `Retry`/`Catch`; `NotifyFailure`; CloudWatch alarms; `CHECK_DLQ`.
- `adminService.approve` with a token sends `SendTaskFailure` if the
  `SendTaskSuccess` callback itself fails, and propagates relief
  `422 VALIDATION_FAILED` details to the caller; `reject` sends
  `SendTaskFailure` when a token is present.
- Human can `reject` any `PENDING_APPROVAL`; reject publishes
  `REQUEST_REJECTED`; releases nothing because no reservation yet;
  cancels assignment separately if `assignmentId` created (use
  `PATCH /assignments/:id/status CANCELLED`, which releases stock).

## 8. Verification

- `infra/scripts/e2e-blanket-run.mjs` — local Blanket Run live-board flow:
  board RBAC/safe DTOs, verified NGO open-for-claim, stock reservation and
  withdraw/reopen compensation, atomic volunteer claim, delivery/fulfillment,
  admin auto-assignment, reservation-aware claim blocking, cancellation
  release, and audit entries; prints `E2E BLANKET RUN PASSED`.
- `infra/scripts/e2e-local.mjs` — local full lifecycle; prints
  `E2E PASSED`.
- `infra/scripts/e2e-test.mjs` — full E2E + S3 photo + proof + inventory
  + notifications + audit + export + optional `CHECK_DLQ=1` + DLQ
  `SQS_*_DLQ_URL`s; `BASE_URL`; local + AWS smoke. Notification check
  polls up to 15 s; `CHECK_DLQ` verified empty locally.
- Unit: Workflow Runner, Admin `SendTaskSuccess` / `SendTaskFailure`,
  Relief matching + reservation + scheduled checks; AI mock.
- Scheduled checks can be smoke-tested by `POST`ing internal endpoints
  with `x-internal-secret`.
