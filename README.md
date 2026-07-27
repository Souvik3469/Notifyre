# Notifyre

Notification infrastructure as a service — one API call, and Notifyre routes it to the right
channel (email, in-app, push, SMS), with queuing, retries, dedup, preference-aware routing, and
delivery tracking. See `.claude/CLAUDE.md` for the full product context, and `docs/` for the Phase 0
design artifacts (PRD, system design, DB schema, API contract).

**Current phase:** Phase 1 — Foundation & Core Engine, near complete. Notifications,
Projects/API-keys (self-service — see below), Templates, User Preferences, and Widget Auth are all
implemented and tested (60 unit tests + a real e2e suite, CI on every push). Only Analytics remains
unbuilt on the API side; the dashboard, the widget, and the SDK (Phase 2) haven't started. See
`docs/api-contract.md` for the full picture.

One thing worth knowing up front: **creating a project requires no authentication** — `POST
/v1/projects` works like signing up for Resend or Postmark, returning a working API key
immediately. Managing that project's keys afterward requires a valid key for that same project, not
a session login. This was a deliberate call, not an oversight — real dashboard session auth is
Phase 2 work, and there's no dashboard yet to log into. See the "Projects & API Keys" section of
`docs/api-contract.md` for the reasoning.

---

## Prerequisites

- Node.js 20+
- Docker (for local Postgres + Redis)
- npm (this repo uses npm workspaces, not pnpm)

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Start infra — Postgres on localhost:5433, Redis on localhost:6379
#    (Postgres is on 5433, not 5432, in case you already have a native Postgres
#    running locally — check with `lsof -i :5432` if you're not sure.)
docker compose up -d

# 3. Generate the Prisma client
npm run db:generate

# 4. Apply migrations (first run only — the migration is already committed)
npm run db:migrate

# 5. Get an API key — either works:
npm run db:seed
# → prints: API Key (copy this, it will not be shown again): nfy_test_...
#
# ...or the real self-service endpoint, once the API is running (step 6):
#   curl -X POST http://localhost:3001/v1/projects \
#     -H "Content-Type: application/json" \
#     -d '{"name":"My Project","ownerEmail":"you@example.com"}'

# 6. Start the API
cd apps/api && npm run dev
# → Notifyre API running on http://localhost:3001
# → API docs (Swagger) at http://localhost:3001/docs
```

Day to day, only step 6 is needed — steps 3–5 are one-time, or repeat step 3 whenever
`packages/database`'s schema changes.

To stop: `Ctrl+C` the API, then `docker compose down` (add `-v` only if you want to wipe the DB/Redis
volumes).

---

## Testing it

**Automated:** from `apps/api`, `npm test` runs 60 unit tests (services, guards, providers —
mocked DB/Redis), and `npm run test:e2e` runs a real integration suite against Postgres + Redis
(the create-project → send-notification flow, auth rejection, validation). Both also run in CI
(`.github/workflows/ci.yml`) on every push/PR to `main`.

**Manually via Postman:** a ready-to-import collection lives at
[`docs/notifyre.postman_collection.json`](docs/notifyre.postman_collection.json) — covers the happy
path (send → list → get-by-id) plus the main validation/auth edge cases, with assertions built in.
Import it, set the collection's `apiKey` variable to a key (from `npm run db:seed` or `POST
/v1/projects`), and run the **Happy Path** folder first (it captures `notificationId`/
`idempotencyKey` for the later requests).

**WebSocket / real-time in-app channel** — mint a token via the real endpoint:
```bash
curl -X POST http://localhost:3001/v1/widget/token \
  -H "Authorization: Bearer nfy_test_..." -H "Content-Type: application/json" \
  -d '{"userId":"usr_smoketest"}'
```
```js
io('http://localhost:3001/widget', { auth: { token } }).on('notification', console.log)
```

To inspect/edit DB rows directly (e.g. to test an expired API key): `npm run db:studio`.

---

## Repo layout

See [`.claude/architecture/hld.md`](.claude/architecture/hld.md) for the full folder-to-feature map,
and [`.claude/architecture/features.md`](.claude/architecture/features.md) for a feature-to-file
lookup table.

```
apps/
  api/          NestJS backend — the notification engine (Phase 1, near complete)
  dashboard/    Customer control plane — scaffolded with Vite + React (not Next.js — the original
                plan changed; CLAUDE.md/hld.md/system-design.md are reconciled), not started
  widget/       Embeddable notification bell (not started)
packages/
  sdk/          Node.js SDK (placeholder class only)
  types/        Shared TypeScript types
  database/     Prisma schema, migrations, seed script
```
