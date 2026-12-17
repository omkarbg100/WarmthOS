# Workflow Orchestration

## 1. Two runtime modes

- **Local (`APP_ENV=local`):** in-process **Workflow Runner**
  (`backend/services/workflow-runner`, port `3006`) consumes
  `warmthos-ai-analysis-queue`. It runs a lighter local workflow; human
  approval stays in Admin/Audit; requests wait in `PENDING_APPROVAL`; local
  E2E verifies the full lifecycle. Docker Compose runs `workflow-runner`;
  `docker-compose.aws.yml` disables it (`profiles: [local-only]`).
- **AWS (`APP_ENV=aws`):** **AWS Step Functions** state machine
  (`infra/step-functions/relief-workflow.asl.json`, Terraform
  `aws_sfn_state_machine.relief`, `STEP_FUNCTIONS_RELIEF_ARN`); human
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

- **Local:** Workflow Runner `pollOnce`.
- **AWS:** **Remaining gap** — Terraform does not yet attach a
  SQS→StepFunctions trigger (no Lambda event source mapping / EventBridge
  Pipes; `STEP_FUNCTIONS_RELIEF_ARN` is passed to relief-core but unused
  there). A standalone worker **`infra/scripts/sqs-to-stepfunctions.mjs`**
  implements it and can be run (LocalStack testing needs Step Functions
  support + `aws_cloudwatch_event_connection.internal`); checklist `execute.md`
  Step 8 says local/LocalStack parity. Until wired, run the worker manually
  or have an external piper call `StartExecution`. See
  [remaining-work.md](./remaining-work.md).

## 3. Step Functions state machine (`relief-workflow.asl.json`)

```text
ValidateRequest → AIAnalysis → CheckInventory → HumanApproval
                → AssignResources → SendNotification → END
                (any Catch on ValidateRequest / AIAnalysis / CheckInventory /
                 HumanApproval / AssignResources → NotifyFailure → END)
```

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
- `ResultPath=$.approval`; paused until a human calls Admin/Audit
  `POST /api/admin/recommendations/:requestId/approve` or `.../reject`
  with `taskToken`. **Approve:** Admin runs relief `/internal/relief/approve`
  **and** `SendTaskSuccess(taskToken, { requestId, approved:true, ngoId,
  volunteerId })`. **Reject:** `SendTaskFailure(taskToken, { error:
  "Rejected", cause })`. On `SendTaskSuccess`, `$.approval` = output JSON.
- **No timeout** configured in ASL; stale paused executions need manual
  cleanup (see remaining); EventBridge `warmthos-pending-request-sla`
  alerts admins.
- **Who can approve:** Admin or authorized NGO; `assertNgoScope`;
  `assertNgoRecommendationScope`; re-validation + atomic reserve inside
  Relief `approvalService.approve`, which would run **again** on
  `AssignResources` in Step Functions — in AWS, `HumanApproval` callback
  approval path calls relief approve itself, and `AssignResources` would
  re-run it. Local flow approves via Admin independently of Step Functions.
  (Track as hardening; verify before enabling AWS Step Functions
  end-to-end.)

### `AssignResources`
`POST $.reliefBaseUrl/internal/relief/approve`
`{ requestId, ngoId: $.approval.ngoId, volunteerId: $.approval.volunteerId,
volunteerName?, actorId: "step-functions" }`. Full matching validation +
inventory `reserve` + `assignmentService.create`. `409 INSUFFICIENT_STOCK`
/ `422 VALIDATION_FAILED` → `Catch → NotifyFailure`. Retries 2 / 2 s.
**Inventory is only reserved here in Step Functions mode if not already
reserved by Admin `SendTaskSuccess` handler** (see note above; verify
exactly-once reservation before AWS production use).

### `SendNotification`
SQS `warmthos-notifications-queue` `{ event: "REQUEST_APPROVED",
requestId, message }`. (Relief `approvalService.approve` also publishes
`REQUEST_APPROVED`.) `SendNotification` in Step Functions **may duplicate**
approval notifications; **idempotency in Notification service** is keyed
on `event:requestId:recipientId`, but recipients/keys differ between the
two sends (`recipientId=citizenId` vs `recipientId` omitted →
`'broadcast'`, and `eventId` precedence), so duplicates are possible.
Hardening tracked.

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
- **Steps not run locally by Workflow Runner:** `ValidateRequest`,
  `CheckInventory`, `HumanApproval` `waitForTaskToken`, `AssignResources`
  `SendNotification`, `NotifyFailure`, EventBridge (can be invoked
  manually). Human approval via Admin routes independently re-validates.
- **`infra/scripts/sqs-to-stepfunctions.mjs`:** receive `requestId`;
  `StartExecution(stateMachineArn, name, input)`; `DeleteMessage`. Input
  includes `reliefBaseUrl`, `aiBaseUrl`, `workflowEventsQueueUrl`,
  `notificationsQueueUrl`, `internalSecret`, `connectionArn`, `triggeredBy`.
- `POLL_INTERVAL_MS`; start/stop; `stats`. `GET /health`.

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
| `warmthos-expired-assignment-check` | `rate(30 minutes)` | Relief `/internal/relief/checks/expired-assignments` | `ASSIGNED` assignments older than `UNCLAIMED_ASSIGNMENT_MINUTES` (30); `EXPIRED_ASSIGNMENT` to `admins`; returns `{checked,escalated,maxAgeMinutes,assignments}`. No auto-cancel. |
| `warmthos-low-inventory-check` | `rate(6 hours)` | Relief `/internal/relief/checks/low-inventory` | `availableQuantity <= LOW_INVENTORY_THRESHOLD` (5); `LOW_INVENTORY` notifications; returns `{checked,alerts,threshold,items}`. |

**Scheduled-check idempotency (honest state).** `warmthos-processed-events`
deduplicates per `eventId`, but callers don't set `eventId`; derivation
falls back as shown in [data-model.md](./data-model.md#4-sqs-topology).
Consequences in current code:

- `PENDING_REQUEST_SLA`: `eventId = PENDING_REQUEST_SLA:<requestId>:admins`
  → first escalation claims; **repeat runs while still pending are
  suppressed permanently** (no expiry on processed events; no re-alert
  cadence). Locally verified only for presence, not repeat cadence.
- `EXPIRED_ASSIGNMENT`: `eventId = EXPIRED_ASSIGNMENT:<requestId>:admins`
  → first escalation per request claims; repeat checks suppressed.
- `LOW_INVENTORY`: no `requestId` / `eventId`; falls back to per-publish
  SQS `messageId` → **no cross-run dedup**; repeated scheduled runs can
  re-notify for the same still-low item.
- Audit `PENDING_REQUEST_SLA_CHECK` is appended per run (not idempotent);
  `checked` / `breached` counts reflect current scan.

Correcting re-alert cadence + explicit `eventId` (e.g.
`PENDING_REQUEST_SLA:<requestId>:<breachCount>` / `eventId` per item per
scheduled window) is [remaining work](./remaining-work.md).

## 6. Request + assignment state machines

**Request:** `SUBMITTED → PENDING_APPROVAL → ASSIGNED → IN_TRANSIT →
DELIVERED`; `REJECTED`, `CANCELLED`. `recommendationService.apply`
`PENDING_APPROVAL`. `approvalService.approve` `ASSIGNED`.
`assignmentService.updateStatus` `IN_TRANSIT`, `DELIVERED`; request
`PICKED_UP` on assignment does not sync request `PICKED_UP`.
**Assignment:** `ASSIGNED → PICKED_UP → IN_TRANSIT → DELIVERED`;
`CANCELLED`. **Inventory:** reserve → (release on `CANCELLED`) /
(fulfill on `DELIVERED`); `availableQuantity` at `DELIVERED` unchanged
(reservation converted); `RESERVED` stock not restored to `available`.

## 7. Idempotency, retries, failures

- SQS at-least-once; **Notification `warmthos-processed-events`
  idempotency**; **inventory conditional reservation**; `auditId`
  `attribute_not_exists`; request-level `assignmentId`. Step Functions
  retries may re-invoke `AssignResources` after partial success; verify
  exactly-once in AWS mode (see remaining). SQS DLQs; Step Functions
  `Retry`/`Catch`; `NotifyFailure`; CloudWatch alarms; `CHECK_DLQ`.
- `adminService.approve` `422 VALIDATION_FAILED` → in AWS `Catch →
  NotifyFailure`, not `SendTaskFailure`, on Admin path; `SendTaskFailure`
  sent only on `reject` currently; hardening listed.
- Human can `reject` any `PENDING_APPROVAL`; reject publishes
  `REQUEST_REJECTED`; releases nothing because no reservation yet;
  cancels assignment separately if `assignmentId` created (use
  `PATCH /assignments/:id/status CANCELLED`, which releases stock).

## 8. Verification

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
