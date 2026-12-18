# Frontend

React + Tailwind CSS SPA. Vite. Build output `frontend/dist`. Local Docker
nginx + Docker Compose; AWS S3 + CloudFront (Terraform-managed, with `/api/*`
forwarded to the ALB); production `npm run build`. Manual vendor chunk
splitting in `vite.config.js` (`react`, `react-query`, `aws`, `http`,
`icons`) keeps the main chunk under the >500 kB warning threshold.

## Stack
- `react`, `react-router-dom`, `@tanstack/react-query`, `axios`,
  `aws-amplify`, `lucide-react`, Tailwind CSS, Vite.
- `frontend/vite.config.js` `envDir: '..'`; root `.env` `VITE_*`.
- `frontend/nginx.conf`, `frontend/Dockerfile` (multi-stage).
- `frontend/src/main.jsx`, `App.jsx`, `components/Layout.jsx`,
  `components/ProtectedRoute.jsx`, `context/AuthContext.jsx`,
  `config/amplify.js`, `config/api.js`, `index.css`.

## Vite environment
- `VITE_API_BASE_URL` (default `http://localhost:3000/api`)
- `VITE_AUTH_MODE=local|aws`
- `VITE_AWS_REGION`
- `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`
- `VITE_DEMO_<ROLE>_EMAIL` and `VITE_DEMO_<ROLE>_PASSWORD` for
  `CITIZEN`, `NGO`, `VOLUNTEER`, and `ADMIN` (optional demo login buttons)
- AWS Amplify `Authenticator`-style Cognito in `amplify.js`; **local
  fallback** `VITE_AUTH_MODE=local` + local JWT; token retrieval
  (`getAuthToken`); login/register/logout. Password reset and email
  verification are intentionally not implemented in the frontend.
- Built via Docker Compose `args` `VITE_*`; CI `VITE_AUTH_MODE=aws`.

## API client (`config/api.js`)
- Axios `api` instance `baseURL=VITE_API_BASE_URL`.
- Request interceptor: `Authorization: Bearer <token>` (Cognito JWT or
  local JWT); `x-correlation-id`; content-type.
- Response interceptor: normalize `error.response.data.error.message` /
  `detail` / `message` + `code`, correlation id; `401` handling per
  `amplify.js`; query invalidation per page.
- React Query `QueryClient`; `useQuery`, `useMutation`; polling on request
  detail while `SUBMITTED` / `PENDING_APPROVAL`.

## Auth & routing
- `AuthContext` `{ user, loading, login, logout, register, isAuthed,
  authMode }`; `user.role`, `user.userId`, `user.ngoIds`;
  role claims `CITIZEN|NGO|VOLUNTEER|ADMIN`; `POST /auth/sync` to sync
  profile in AWS mode; local register returns token; AWS mode uses the
  Cognito session.
- `ProtectedRoute roles=[…]`; `HomeRedirect` `CITIZEN→/citizen`,
  `NGO→/ngo`, `VOLUNTEER→/volunteer`, `ADMIN→/admin`.
- `Layout` shell (nav per role; notifications badge); dark "WarmthOS"
  winter-relief styling.

### Routes
**Public:** `/login`, `/register`.
**Citizen** (`CITIZEN`): `/citizen`, `/citizen/new`, `/citizen/requests/:id`.
**NGO** (`NGO`): `/ngo`, `/ngo/inventory`, `/ngo/recommendations`.
**Volunteer** (`VOLUNTEER`): `/volunteer`, `/volunteer/profile`.
**Admin** (`ADMIN`): `/admin`, `/admin/ngos`, `/admin/approvals`,
`/admin/audit`. **Shared:** `/notifications`, `/`. Wildcard `*` → `/`.
**Auth pages:** `pages/auth/Login.jsx`, `pages/auth/Register.jsx`
(no password-reset or email-verification UI).

## Pages

### Citizen
- `CitizenDashboard` — list relief requests + status timeline; submit
  shortcut; notifications; `request.status` `SUBMITTED → PENDING_APPROVAL
  → ASSIGNED → IN_TRANSIT → DELIVERED`, `REJECTED`, `CANCELLED`;
  `aiRecommendation`; `priorityScore`; `urgency`; `assistanceType`;
  `createdAt`.
- `NewRequest` — relief request form: `region`, `assistanceType`
  (`BLANKETS`, `CLOTHES`, `FOOD`, `MEDICINES`, `SHELTER`), `quantity`,
  `urgency` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `description`,
  `latitude` / `longitude` location picker; optional `citizenName`,
  `contactPhone` (schema); optional **S3 photo upload**
  `POST /relief/requests/:id/upload-url` + presigned `PUT` (`Content-Type`).
  **Request photos** attached after creation; `photos[]` key recorded at
  presigned-URL creation. `quantity` int 1–1000; `description` max 2000;
  `region`; `assistanceType`. `urgency` `LOW|MEDIUM|HIGH|CRITICAL`.
- `RequestDetail` — request info; AI `reasoning`; `rankedNgoIds`;
  `candidateVolunteers`; `model`; `audit` events; assignment + status
  updates; proof download; `GET /relief/requests/:id`; `GET
  /relief/assignments?…`; request status timeline.

### NGO
- `NgoDashboard` — NGO profile; registration (`name`, `region`,
  `latitude`, `longitude`, `coverageRadiusKm`, `categories`, `address`,
  `contact*`); `verificationStatus` `PENDING|VERIFIED|REJECTED`;
  `rejectionReason`; **NGO verification documents** upload
  (`POST /auth/ngos/:ngoId/documents/upload-url` + S3 presigned PUT;
  `documents[]`); verification hints; `ngoIds` refresh; `NGO_RECOMMENDATION`
  alerts; `notification preferences` shortcut.
- `Inventory` — per-category inventory `BLANKETS|CLOTHES|FOOD|MEDICINES|
  SHELTER`; `availableQuantity`, `reservedQuantity`, `region`;
  `POST /relief/inventory/:ngoId` upsert; restock (sets
  `availableQuantity`, preserves reserved); **regional inventory**
  `GET /relief/inventory/summary/regional`; `GET /relief/inventory/:ngoId`;
  low-stock; `ngoIds` scope. `inventory history` if rendered per service.
- `Recommendations` — incoming **AI-recommended requests** for this NGO;
  explanation cards: `reasoning`, `priorityScore`, `urgency`,
  `assistanceType`, `quantity`, `rankedNgoIds`, `distanceKm`, `model`;
  `GET /admin/recommendations/pending` or `/relief/recommendations`;
  **Approve** `POST /admin/recommendations/:id/approve` `{ ngoId,
  volunteerId, volunteerName? }`; **Reject** `POST
  /admin/recommendations/:id/reject` `{ reason? }`; authorized NGO scope;
  volunteer roster `GET /internal…` exposed admin-side; choose
  `volunteerId`; `VALIDATION_FAILED` display; `PENDING_APPROVAL`.
- `NgoDashboard` + `Recommendations` + `Inventory` + `Volunteer` roster
  (rendered in `Recommendations` / `NgoDashboard` per page).

### Volunteer
- `VolunteerDashboard` — assigned delivery queue; `ASSIGNED`, `PICKED_UP`,
  `IN_TRANSIT`, `DELIVERED`, `CANCELLED`; `pickup`, `dropoff`,
  `distanceKm`, `category`, `quantity`, `requestId`, `ngoId`; `events`
  timeline; **Status updates** `PATCH /relief/assignments/:id/status`
  `PICKED_UP → IN_TRANSIT → DELIVERED`; `CANCELLED`; **Proof-of-delivery
  photo upload** `POST /relief/assignments/:id/proof-url` + S3 presigned
  PUT; `proofKeys`; `DELIVERY_COMPLETED`.
- `VolunteerProfile` — `name`, `region`, `latitude`, `longitude`,
  `skills`, `vehicle`, `availability` `AVAILABLE|BUSY|OFFLINE`;
  `POST /auth/volunteers/profile`; `PATCH /auth/volunteers/availability`;
  `volunteerId=vol_<userId>`.

### Admin / Audit (`ADMIN`)
- `AdminDashboard` — **Operations dashboard**: `pending`, `assigned`,
  `delivered`; **Reserved stock**; **Regional deficits** (from
  `GET /relief/inventory/summary/regional`, `region`, `category`,
  `available`, `reserved`, `deficit`; `LOW_INVENTORY_THRESHOLD` client
  `5`); `LOW_INVENTORY`; `PENDING_REQUEST_SLA`; human-in-the-loop
  reminder; `checkPendingSla`. Richer backend KPIs are
  [remaining](remaining-work.md).
- `NgoVerification` — **Pending NGO verification queue**; NGO details;
  `documents`; **S3 verification document download**
  `GET /admin/ngos/:ngoId/documents/download-url?key=…` presigned;
  `documents` keys; approve/reject `POST /admin/ngos/:ngoId/verify`
  `{ status, reason? }`; `rejectionReason`; `verifiedAt`, `verifiedBy`.
- `Approvals` — **human-in-the-loop review queue** for AI recommendations
  + assignments; recommendation `reasoning`, `priorityScore`, `urgency`,
  `rankedNgoIds`, `candidateVolunteers`, `model`; matching checks; choose
  `ngoId`, `volunteerId`, `volunteerName`; approve/reject + `reason`;
  `PENDING_APPROVAL`; `ASSIGNED`; audit; Step Functions `taskToken`
  passthrough when present.
- `AuditLogs` — **searchable audit log table** (client-side search/filter);
  `auditId`, `actorId`, `actorRole`, `action`, `entityType`, `entityId`,
  `createdAt`, details; `GET /admin/audit-logs?limit=`; **S3 report
  export trigger** `POST /admin/reports/export`; JSON + CSV download URLs
  (`downloads.json`, `downloads.csv`, `downloadUrl`); `AUDIT_EXPORT`.
- `Notifications` (shared `/notifications`) — inbox; `event`, `title`,
  `message`, `requestId`, `assignmentId`, `read`, `createdAt`; mark read;
  **notification preferences** `inApp`; `POST
  /notifications/preferences`; `PATCH /auth/me` preferences; real-time
  updates per React Query invalidation / polling; `WORKFLOW_FAILED`,
  `PENDING_REQUEST_SLA`, `LOW_INVENTORY`, `EXPIRED_ASSIGNMENT`.

## Demo role login

- `frontend/src/config/demo.js` reads `VITE_DEMO_CITIZEN_*`,
  `VITE_DEMO_NGO_*`, `VITE_DEMO_VOLUNTEER_*`, and `VITE_DEMO_ADMIN_*`.
- A demo button appears on `/login` only when both email and password are
  configured for that role. Clicking it signs in with those credentials and
  routes to `/citizen`, `/ngo`, `/volunteer`, or `/admin` based on the
  authenticated user's role.
- Demo credentials are compiled into the frontend bundle; use dedicated demo
  accounts only. In AWS mode the accounts must exist in Cognito.

## Build & test
```bash
cd frontend
npm ci
npm run dev        # vite :5173
npm run build      # production bundle (vendor chunks split; no size warning)
```
Full-stack Docker: `docker compose up -d --build` → `http://localhost:5173`.
CI builds production + runs backend tests (`.github/workflows/deploy.yml`).

## Known frontend gaps (honest)
- Password reset and email verification are intentionally out of scope for
  the frontend; AWS Cognito accounts must be confirmed outside the frontend
  if the user pool requires it.
- `AdminDashboard` consumes rich backend KPIs; `AuditLogs` uses
  server-side filters with cursor pagination; `AuditLogs` `GET` requires
  `ADMIN`. `Approvals` shows candidate NGOs/volunteers + validation details.
- Photo uploads rely on S3 presigned `PUT`; server records key at URL
  creation, doesn't verify upload completion.
- No frontend automated test suite (Vitest/Playwright) in repo; E2E at
  `infra/scripts/e2e-test.mjs` + `e2e-local.mjs`.
