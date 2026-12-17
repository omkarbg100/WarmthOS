# AI Agent Service & LLM Usage

## 1. Which LLM is used currently?

**Short answer for this checkout, right now: no LLM is being called.**
`APP_ENV=local` and `AI_MODE=mock` are set in the root `.env`, and
`GET http://localhost:3003/health` reports `"aiMode": "mock"`. In `mock`
mode every recommendation is produced by a deterministic, rule-based
generator (`build_recommendation()` in
`backend/services/ai-agent/app/agents.py`); the `model` field in outputs is
`"mock-deterministic"`. (If Bedrock calls are attempted but fail, outputs
fall back to grounded deterministic content with `model="mock-fallback"`.)

**Which LLM is used when AI is enabled: Amazon Bedrock, Anthropic Claude.**
Specifically **Anthropic Claude 3.5 Sonnet**, Bedrock model id
**`anthropic.claude-3-5-sonnet-20240620-v1:0`**, invoked through the
**Strands Agents SDK** (`strands-agents`) `BedrockModel`, in
`AWS_REGION` (default `us-east-1`). The model id is configurable via
**`BEDROCK_MODEL_ID`**; it is not hard-coded — every reference in this repo
(including `.env`, `.env.example`, `.env.aws.example`, Terraform, secrets
templates, and `app/config.py`) uses the same default value
`anthropic.claude-3-5-sonnet-20240620-v1:0`. There is no OpenAI / Anthropic
direct / Ollama / other LLM provider in the codebase. Bedrock Guardrails
are wired: when `BEDROCK_GUARDRAIL_ID` is set, the AI agent passes
`guardrailIdentifier`/`guardrailVersion` on Bedrock calls. The `model`
field in a returned recommendation reports which engine produced it
(`mock-deterministic`, `mock-fallback`, `mock`→…, or the Bedrock model id).

**Enabling it.** Set `AI_MODE=bedrock` (local testing against Bedrock needs
real AWS credentials; `AWS_ENDPOINT_URL` in local mode would point Bedrock
at `http://localhost:4566`, which LocalStack cannot serve Bedrock for unless
a Bedrock-compatible proxy exists). In `APP_ENV=aws`, `AI_MODE` defaults to
`bedrock`; Terraform sets `AI_MODE=bedrock`, `BEDROCK_MODEL_ID`, `AWS_REGION`,
`COGNITO_*`, `INTERNAL_SERVICE_SECRET`. `.env.aws.example` ships
`AI_MODE=bedrock`. Required IAM: `bedrock:InvokeModel` /
`bedrock:InvokeModelWithResponseStream` on the model (`infra/iam/ai-agent.json`,
Terraform `aws_iam_role.task["ai-agent"]`, `infra/secrets/bedrock.template.json`
for accounts without instance-role access). **Bedrock model access must be
enabled in the AWS account** for Claude 3.5 Sonnet in the target region.
Verify with `python -m pytest`, `GET /health`, then a real
`POST /api/ai/analyze-request`.

## 2. Current (mock) behavior in detail

`build_recommendation(request, inventory, ngos, volunteers)`:

- `assistanceType` = request `assistanceType` (default `BLANKETS`); no LLM
  reclassification. Input categories are validated upstream against
  `BLANKETS | CLOTHES | FOOD | MEDICINES | SHELTER`.
- `urgency` = request `urgency` (default `MEDIUM`); pass-through.
- `priorityScore` (0–100): base by urgency `{ LOW:30, MEDIUM:55, HIGH:75,
  CRITICAL:92 }`; `+ min(10, max(0, quantity-1) * 1.5)`; cap 100; rounded 1dp.
- `rankedNgos`: verified NGOs returned by `find_eligible_ngos`, sorted by
  `distanceKm`, top 5; entries `{ ngoId, distanceKm, reasoning }`; reasoning
  template `"Verified NGO <name> within <distanceKm>km"`.
- `candidateVolunteers`: first 5 available volunteers; `{ volunteerId, name,
  distanceKm: null }`.
- `reasoning` template stating classification, urgency, regional available
  stock for category, counts of eligible NGOs / volunteers, priority.
- `model="mock-deterministic"`.

`assistant()` in mock mode returns a grounded template answer (region,
category, `available`, `reserved`, eligible NGO count, volunteer count,
question, context echo, reminder that backend validation + human approval
control assignments); `model="mock-deterministic"`. Whether eligible NGOs are
computed depends on `region` + `latitude` + `longitude` in `context`.

## 3. Bedrock mode: what the LLM actually does

### 3.1 Analyze pipeline (`analyze(request_id)`)

1. **Gather grounded facts first** (no LLM yet):
   `get_relief_request`, `get_regional_inventory`, `find_eligible_ngos`,
   `find_available_volunteers`.
2. **Build deterministic baseline** `build_recommendation(...)`.
3. **`_analyze_with_strands(request_id, fallback)`** when
   `settings.ai_mode == "bedrock"`:

```python
model = BedrockModel(
    region_name=settings.aws_region,
    model_id=settings.bedrock_model_id,      # BEDROCK_MODEL_ID
    max_tokens=1200,
    endpoint_url=settings.aws_endpoint or None,   # only in local mode
)
agent = Agent(
    model=model,
    tools=_approved_strands_tools(tool),     # read-only
    system_prompt=(...),                     # see §4
    callback_handler=None,
)
result = await agent.invoke_async(
    f"Analyze relief request {request_id}. Request ID in output must be {request_id}.",
    structured_output_model=Recommendation,
)
```

   - `result.structured_output` (Pydantic-validated `Recommendation`) is
     returned; `requestId` forced to the input; `model` set to
     `BEDROCK_MODEL_ID`. If `invoke_async` raises, returns `None`, or
     structured output is empty → `_refine_with_bedrock`.
4. **`_refine_with_bedrock(fallback)`** (reached only when Strands failed):
   raw `boto3` `bedrock-runtime` `invoke_model`. Body is **Anthropic
   Messages API on Bedrock**: `{ "anthropic_version": "bedrock-2023-05-31",
   "max_tokens": 300, "messages": [ { "role":"user", "content": <prompt> } ]
   }`, `modelId=BEDROCK_MODEL_ID`, `contentType=accept="application/json"`.
   Prompt asks for a concise **max 90-word human-readable justification**,
   grounded in the deterministic recommendation, no invented facts.
   `anthropic_version` value `bedrock-2023-05-31`. Response `content[]`
   `text` parts concatenated; if non-empty it **replaces only `reasoning`**
   (truncated to 1500 chars); `model` set to `BEDROCK_MODEL_ID`. On any
   exception `model="mock-fallback"`; all other fields remain from the
   grounded baseline. **Facts, ranking, scores, NGOs, volunteers are never
   taken from the LLM in the fallback;** in `_analyze_with_strands` success
   path fields come from Strands structured output but downstream backend
   re-validation still decides.
5. **Deterministic baseline** is always authoritative if Bedrock is
   unavailable, slow, misconfigured, or returns invalid output. The service
   never hard-fails because of AI. (`_refine_with_bedrock` can add latency;
   hardening this fallback chain is listed in
   [remaining-work.md](./remaining-work.md).)

### 3.2 Assistant pipeline

`assistant(question, context)` when `AI_MODE=bedrock`: Strands `Agent`,
same read-only tools, `max_tokens=800`, system prompt (§4.2); prompt =
`Question + Context JSON (truncated to 4000 chars)`; `invoke_async`; answer
= `str(result).strip()`; if empty → deterministic grounded answer;
`model=BEDROCK_MODEL_ID`. **No `structured_output_model`.** On exception →
deterministic grounded answer, `model="mock-deterministic"`. Question
validation `min_length=1`; context truncated.

### 3.3 Approved tools (read-only)

Registered as Strands `@tool`s. **No write tools.** HTTP to `Relief Core`
+ `Auth` internal APIs with `x-internal-secret`, 8 s timeout, silent
degradation (`None` / empty). Names + descriptions are what the model sees.

| Tool | Backing call | Returns |
|---|---|---|
| `get_relief_request(request_id)` | `GET /internal/relief/requests/<id>` | request or `None` |
| `get_regional_inventory(region, category)` | `GET /internal/relief/inventory/summary/regional?region&category` | `{ region, category, totals, items }` |
| `find_eligible_ngos(latitude, longitude, region, category)` | `GET /internal/auth/ngos/nearby?…&radiusKm=100&status=VERIFIED` | list of verified NGOs w/ `distanceKm`; `[]` if coordinates missing |
| `find_available_volunteers(region)` | `GET /internal/auth/volunteers?region&availability=AVAILABLE` | list of available volunteers |

### 3.4 Structured output schema (`Recommendation`)

```json
{
  "requestId": "req_…",
  "assistanceType": "BLANKETS|CLOTHES|FOOD|MEDICINES|SHELTER",
  "urgency": "LOW|MEDIUM|HIGH|CRITICAL",
  "priorityScore": 76.5,
  "reasoning": "transparent reasoning",
  "rankedNgos": [ { "ngoId": "ngo_…", "distanceKm": 1.2, "reasoning": "…" } ],
  "candidateVolunteers": [ { "volunteerId": "vol_…", "name": "…", "distanceKm": null } ],
  "model": "mock-deterministic | mock-fallback | anthropic.claude-3-5-sonnet-20240620-v1:0"
}
```

`AssistantResponse`: `{ answer, model }`. Relief Core `recommendationSchema`
re-validates `assistanceType`, `urgency`, `priorityScore` 0–100, `rankedNgos`
(`ngoId`, `distanceKm?`, `reasoning`), `candidateVolunteers`, `requestId`;
invalid AI output → `4xx VALIDATION_ERROR`, workflow `NotifyFailure`, no
consequential writes. AI recommendation stored on request `aiRecommendation`
+ `warmthos-recommendations`; request `PENDING_APPROVAL`.

## 4. Prompts

### 4.1 Analyze system prompt (verbatim)

> You are WarmthOS, a winter-relief coordination agent. Use only approved read
> tools. Do not perform consequential writes. Classify assistance type,
> evaluate urgency, recommend a transparent priority score, rank eligible
> verified NGOs, suggest available volunteers, and explain reasoning from
> tool outputs. Never invent facts. Return strict Recommendation JSON.

### 4.2 Assistant system prompt (verbatim)

> You are a WarmthOS operational assistant for NGOs and Admins. Answer only
> from approved read tools and provided context. Summarize inventory, eligible
> NGOs, volunteer availability, request status, and operational concerns.
> Never invent facts. Never perform consequential writes. Say when data is
> unavailable.

### 4.3 `_refine_with_bedrock` prompt (verbatim template)

> You are WarmthOS, a winter-relief prioritisation assistant. Given this
> grounded recommendation, write a concise (max 90 words) human-readable
> justification. Do not invent facts.
>
> Recommendation: `<recommendation JSON>`

## 5. What the LLM cannot do (safety contract)

From `Readme.md`, `execute.md`, code comments, system prompts:

- **Recommendation-only.** AI classifies, scores, ranks, explains; it never
  assigns, reserves, rejects, approves, notifies, verifies NGOs, writes
  inventory, or mutates any state. "AI recommends; backend rules validate."
- **Human-in-the-loop.** Consequential actions require Admin or authorized
  NGO approval; `matchingValidationService` re-validation + atomic reservation
  run again server-side regardless of AI output; assignments + rejections
  audited; optional Step Functions `waitForTaskToken`.
- **Grounding.** Facts must come from tool outputs / stored data; no invented
  facts; graceful `None` / empty on upstream failure; say when data is
  unavailable; deterministic grounded fallback; strict Pydantic schemas;
  `priorityScore` clamped 0–100.
- **Scope.** Approved read-only tools only; no arbitrary DB/S3/shell/network
  tools; no secrets in prompts; context truncation; internal-secret
  protection; rate limiting at gateway; least-privilege IAM
  (`bedrock:InvokeModel`, read-only data access for AI service role).
- **Humans remain accountable.** Backend validation + human approval control
  real-world consequences; monitoring + audit trail.

## 6. Configuration reference (AI agent)

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `local` | `local` / `aws`; `is_local = app_env != "aws"` |
| `AI_MODE` | `mock` local / `bedrock` aws | `mock` or `bedrock`. **Currently `mock`.** |
| `BEDROCK_MODEL_ID` | `anthropic.claude-3-5-sonnet-20240620-v1:0` | Bedrock model id |
| `AWS_REGION` | `us-east-1` | Bedrock + AWS region |
| `AWS_ENDPOINT_URL` | `""` | LocalStack endpoint (local only); `""` in AWS |
| `INTERNAL_SERVICE_SECRET` | `<local-internal-secret>` | service-to-service auth |
| `RELIEF_SERVICE_URL` | `http://localhost:3002` | Relief Core base URL |
| `AUTH_SERVICE_URL` | `http://localhost:3001` | Auth base URL |
| `PORT` / `AI_PORT` | `3003` | listen port |
| `ENABLE_XRAY` | `false` | X-Ray |
| `LOG_LEVEL` | `info` | logging |

Root `.env` loading: repo-root `.env` then local `.env` (`python-dotenv`).

## 7. Cost & latency notes

- `mock` mode: no model cost; instant.
- `bedrock` mode: per-request Strands agent run (tool calls + token usage;
  `max_tokens=1200`, model Claude 3.5 Sonnet pricing per AWS Bedrock) plus
  occasional `_refine_with_bedrock` call (`max_tokens=300`); assistant
  `max_tokens=800`. Latency depends on tool calls. Implemented hardening:
  Bedrock `Config` `read_timeout`/`connect_timeout`/`max_retries`, Bedrock
  Guardrails (`BEDROCK_GUARDRAIL_ID`/`BEDROCK_GUARDRAIL_VERSION`), prompt
  size cap (`AI_MAX_PROMPT_CHARS`), tool-output cap
  (`AI_MAX_TOOL_OUTPUT_CHARS`), and sanitized untrusted (user/DB) text.
  Still open: prompt caching, alternate model ids (Claude Haiku / Sonnet 4),
  batching; see [remaining-work.md](./remaining-work.md).

## 8. Tests

`backend/services/ai-agent/tests/test_ai_agent.py` (4 tests, run with
`pytest -q`, all offline):

- `test_health`
- `test_analyze_requires_secret` (403 without `x-internal-secret`)
- `test_analyze_returns_recommendation` (monkeypatched tools; full pipeline
  in `AI_MODE=mock`; strict `Recommendation` shape; `model="mock-deterministic"`;
  `requestId` propagation; `priorityScore` in 0–100; `assistanceType` /
  `urgency` passthrough)
- `test_build_recommendation_deterministic` (pure `build_recommendation`:
  classification fields, priority scoring, NGO ranking by `distanceKm`,
  volunteer candidates, grounded `reasoning`, `model` value; repeated calls
  equal)

Bedrock-branch tests are **not** in the suite; enabling `AI_MODE=bedrock`
requires real AWS Bedrock access + Strands; verify manually per §1. Regression
tests for repository-level DynamoDB query fixes live in Auth, not here.
