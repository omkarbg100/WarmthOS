# Frontend

React + Tailwind CSS SPA. Vite. Build output `frontend/dist`. Local Docker
nginx + Docker Compose; AWS S3 + CloudFront + AWS WAF (Terraform-managed, with
`/api/*` forwarded to the ALB); production `npm run build`. Manual vendor
chunk splitting in `vite.config.js` (`react`, `react-query`, `aws`, `http`,
`icons`) keeps the main chunk under the >500 kB warning threshold.

**Current deployment:** https://<cloudfront-domain> in `ap-south-1`.
The live SPA is served from the private S3 bucket through CloudFront with the
favicon/brand-mark update; cloudfront returns 200 for `/`, `/login`,
`/favicon.svg`, and built JS/CSS assets. The later demo-seed UI commit needs
a fresh frontend build, S3 sync, and CloudFront invalidation to go live.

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
  `CITIZEN`, `NGO`, `VOLUNTEER`, and `ADMIN` (demo login box; buttons are
  enabled when both values are configured)
- AWS Amplify `Authenticator`-style Cognito in `amplify.js`; **local
  fallback** `VITE_AUTH_MODE=local` + local JWT; token retrieval
  (`getAuthToken`); login/register/logout. Password reset and email
  verification are intentionally not implemented in the frontend.
- Built via Docker Compose `args` `VITE_*`; CI `VITE_AUTH_MODE=aws`.
- Current deployed build: `VITE_API_BASE_URL=https://<cloudfront-domain>/api`,
  `VITE_AUTH_MODE=aws`, `VITE_AWS_REGION=ap-south-1`, Cognito pool
  `<cognito-user-pool-id>`, client `<cognito-app-client-id>`.

## API client (`config/api.js`)
- Axios `api` instance `baseURL=VITE_API_BASE_URL`.
- Request interceptor: `Authorization: Bearer <token>` (Cognito JWT or
  local JWT); `x-correlation-id`; content-type.
- Response interceptor: rejects with an `Error` carrying the backend
  `error.message` plus `status`, `code`, `details`, and original `response`
  (so `VALIDATION_FAILED` matching checks and board error codes stay
  available); `401` handling per `amplify.js`; query invalidation per page.
- React Query `QueryClient`; `useQuery`, `useMutation`; polling on request
  detail while `SUBMITTED` / `PENDING_APPROVAL`.

## Auth & routing
- `AuthContext` `{ user, loading, login, logout, register, refreshSession,
  isAuthed, authMode }`; `user.role`, `user.userId`, `user.ngoIds`;
  bootstrap refreshes the stored session via `POST /auth/refresh` so local
  tokens stay current after NGO registration; role claims
  `CITIZEN|NGO|VOLUNTEER|ADMIN`; `POST /auth/sync` to sync profile in AWS
  mode; local register returns token; AWS mode uses the Cognito session.
- `ProtectedRoute roles=[…]`; `HomeRedirect` `CITIZEN→/citizen`,
  `NGO→/ngo`, `VOLUNTEER→/volunteer`, `ADMIN→/admin`.
- `Layout` shell (nav per role; notifications badge); dark "WarmthOS"
  winter-relief styling.

### Routes
**Public:** `/`, `/about`, `/work`, `/past-drives` (static past drives
history), `/memories`, `/network`, `/login`, `/register`.
**Shared protected (`ADMIN|NGO|VOLUNTEER`):** `/drives` (live Blanket Run
board); `/notifications` is protected for all authenticated roles.
**Citizen** (`CITIZEN`): `/citizen`, `/citizen/new`, `/citizen/requests/:id`.
**NGO** (`NGO`): `/ngo`, `/ngo/inventory`, `/ngo/recommendations`.
**Volunteer** (`VOLUNTEER`): `/volunteer`, `/volunteer/profile`.
**Admin** (`ADMIN`): `/admin`, `/admin/ngos`, `/admin/approvals`,
`/admin/audit`. Wildcard `*` → `/`.
**Auth pages:** `pages/auth/Login.jsx`, `pages/auth/Register.jsx`
(no password-reset or email-verification UI).

## Pages

### Shared — Blanket Run and history
- `Drives` (`/drives`, protected for `ADMIN`, verified `NGO`, and
  `VOLUNTEER`) — live relief board polling `GET /relief/blanket-run` every 15
  seconds with region/category filters. Summary cards for stock available,
  open for claim, pending demand, active/at-risk pickups, and stale signals;
  tables/cards for stock groups, open needs, pending demand, and claimed
  pickups. Volunteers can claim open bundles and manage delivery status via
  `My Assignments`; admins or the owning verified NGO can withdraw an open
  bundle. Board access/profile/availability guidance is shown for volunteers.
  At-risk pickups use `events[].at` progress age and display read-only backup
  volunteer/NGO suggestions (no auto-contact/reassignment).
- `PastDrives` (`/past-drives`, public) — moved static drive history,
  accessible from PublicNav (`Past Drives`), the layout, and the board footer.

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
- `NgoDashboard` — linked NGO profiles from `GET /auth/me/ngos` with
  selectable active NGO, live `verificationStatus`
  `PENDING|VERIFIED|REJECTED`, `rejectionReason`, verification guidance,
  and refresh/window-focus status updates; registration form is hidden
  after onboarding and available via "Register another NGO". Registration
  (`name`, `region`, `latitude`, `longitude`, `coverageRadiusKm`,
  `categories`, `address`, `contact*`) immediately refreshes the auth
  session and owned NGO list; **NGO verification documents** upload
  (`POST /auth/ngos/:ngoId/documents/upload-url` + S3 presigned PUT;
  `documents[]`); `NGO_RECOMMENDATION` alerts; link to the Blanket Run board.
- `useActiveNgo` — shared NGO scope hook for `NgoDashboard`, `Inventory`,
  and `Recommendations`; loads owned NGOs, defaults to the newest linked
  NGO, and persists the selected NGO per user so multi-NGO accounts stay
  consistent across pages.
- `Inventory` — per-category inventory `BLANKETS|CLOTHES|FOOD|MEDICINES|
  SHELTER` for the selected NGO; `availableQuantity`, `reservedQuantity`,
  `region`; `POST /relief/inventory/:ngoId` upsert; restock (sets
  `availableQuantity`, preserves reserved); **regional inventory**
  `GET /relief/inventory/summary/regional`; `GET /relief/inventory/:ngoId`;
  low-stock; `ngoIds` scope. `inventory history` if rendered per service.
- `Recommendations` — incoming **AI-recommended requests** for the selected
  NGO; auto-assign/manual/open-for-claim disabled until that NGO is `VERIFIED`;
  explanation cards: `reasoning`, `priorityScore`, `urgency`,
  `assistanceType`, `quantity`, `rankedNgoIds`, `distanceKm`, `model`;
  `GET /admin/recommendations/pending` or `/relief/recommendations`;
  **Approve & auto-assign** `POST /admin/recommendations/:id/auto-assign`
  `{ ngoId }` (nearest available volunteer for the selected NGO); expandable
  **Manual assignment** `POST /admin/recommendations/:id/approve` `{ ngoId,
  volunteerId, volunteerName? }`; **Open for claim**
  `POST /admin/recommendations/:id/open-for-claim` `{ ngoId }` to reserve stock
  and publish the bundle on `/drives`; **Reject** `POST
  /admin/recommendations/:id/reject` `{ reason? }`; authorized NGO scope;
  volunteer roster `GET /internal…` exposed admin-side; `VALIDATION_FAILED`
  display; `PENDING_APPROVAL`; link to Blanket Run board.
- `NgoDashboard` + `Recommendations` + `Inventory` + `Volunteer` roster
  (rendered in `Recommendations` / `NgoDashboard` per page).

### Volunteer
- `VolunteerDashboard` — assigned delivery queue; `ASSIGNED`, `PICKED_UP`,
  `IN_TRANSIT`, `DELIVERED`, `CANCELLED`; `pickup`, `dropoff`,
  `distanceKm`, `category`, `quantity`, `requestId`, `ngoId`; `events`
  timeline; **Status updates** `PATCH /relief/assignments/:id/status`
  `PICKED_UP → IN_TRANSIT → DELIVERED`; `CANCELLED`; **Proof-of-delivery
  photo upload** `POST /relief/assignments/:id/proof-url` + S3 presigned
  PUT; `proofKeys`; `DELIVERY_COMPLETED`; link to find a Blanket Run pickup.
- `VolunteerProfile` — `name`, `region`, `latitude`, `longitude`,
  `skills`, `vehicle`, `availability` `AVAILABLE|BUSY|OFFLINE`;
  `POST /auth/volunteers/profile`; `PATCH /auth/volunteers/availability`;
  `volunteerId=vol_<userId>`; link to the Blanket Run board.

### Admin / Audit (`ADMIN`)
- `AdminDashboard` — **Operations dashboard**: `pending`, `openForClaim`,
  `assigned`, `delivered`; **Reserved stock**; **Regional deficits** (from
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
  `ngoId`, `volunteerId`, `volunteerName`; primary **Approve & auto-assign**
  `POST /admin/recommendations/:id/auto-assign` `{}` (nearest eligible NGO and
  volunteer), fallback manual **Assign manually**, reject + `reason`;
  `PENDING_APPROVAL`; `ASSIGNED`; audit; **Open for claim**
  `POST /admin/recommendations/:id/open-for-claim` `{ ngoId }`; auto-assign
  success summary with selected volunteer/NGO and distance; link to the
  Blanket Run board.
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
- The **Demo login** box always appears on `/login`; a role button is enabled
  only when both email and password are configured for that role. Clicking it
  signs in with those credentials and routes to `/citizen`, `/ngo`,
  `/volunteer`, or `/admin` based on the authenticated user's role.
- Demo credentials are compiled into the frontend bundle; use dedicated demo
  accounts only. In AWS mode the accounts must exist in Cognito.
- Deployed AWS demo emails: `demo.citizen@example.com`,
  `demo.ngo@example.com`, `demo.volunteer@example.com`, and
  `demo.admin@example.com`. The confirmed Cognito accounts use the matching
  demo passwords documented in [aws-setup.md](./aws-setup.md#3-prepare-demo-users).

## Build & test
```bash
cd frontend
npm ci
npm run dev        # vite :5173
npm run build      # production bundle (vendor chunks split; no size warning)
```
Full-stack Docker: `docker compose up -d --build` → `http://localhost:5173`.
CI builds production + runs backend tests (`.github/workflows/deploy.yml`).
The current AWS frontend was built with the deployed `VITE_*` values above,
synced to the frontend bucket, and invalidated through CloudFront manually.
The bucket currently also holds an unrelated preserved object, so avoid
`aws s3 sync --delete` unless the bucket contains only frontend assets.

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
  `infra/scripts/e2e-test.mjs`, `e2e-local.mjs`, and
  `e2e-blanket-run.mjs`. `e2e-blanket-run.mjs` covers board RBAC/safe DTOs,
  NGO open-for-claim, withdraw/reopen stock compensation, atomic volunteer
  claim, delivery/fulfillment, and audit entries; the Vite build is the
  frontend verification gate.
