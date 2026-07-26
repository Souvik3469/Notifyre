# Notifyre

Notification infrastructure as a service — one API call, and Notifyre routes it to the right
channel (email, in-app, push, SMS), with queuing, retries, dedup, preference-aware routing, and
delivery tracking. See `.claude/CLAUDE.md` for the full product context, and `docs/` for the Phase 0
design artifacts (PRD, system design, DB schema, API contract).

**Current phase:** Phase 1 — Foundation & Core Engine, in progress. Only the notification
send/list/get endpoints are implemented and testable today; everything else (Projects/API keys,
Templates, Preferences, Analytics, the dashboard, the widget, the SDK) is still a stub. See
`docs/api-contract.md` for exactly which routes are 🚧 planned vs. live.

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

# 5. Seed a dev Project + API key
#    There is no Projects/API-key endpoint yet — this is currently the only way
#    to get a usable key.
npm run db:seed
# → prints: API Key (copy this, it will not be shown again): nfy_test_...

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

A ready-to-import Postman collection lives at
[`docs/notifyre.postman_collection.json`](docs/notifyre.postman_collection.json) — covers the happy
path (send → list → get-by-id) plus the main validation/auth edge cases, with assertions built in.
Import it, set the collection's `apiKey` variable to the key from `npm run db:seed`, and run the
**Happy Path** folder first (it captures `notificationId`/`idempotencyKey` for the later requests).

For the WebSocket / real-time in-app channel, there's no token-minting endpoint yet, so sign a JWT
by hand:

```js
const jwt = require('jsonwebtoken')
const token = jwt.sign(
  { userId: 'usr_smoketest', projectId: 'seed-project' },
  'change_me_32_chars_minimum', // must match JWT_SECRET in your .env
  { expiresIn: '1h' },
)
```

```js
io('http://localhost:3001/widget', { auth: { token } }).on('notification', console.log)
```

To inspect/edit DB rows directly (e.g. to test an expired API key, or set a `UserPreference` since
there's no endpoint for it): `npm run db:studio`.

---

## Repo layout

See [`.claude/architecture/hld.md`](.claude/architecture/hld.md) for the full folder-to-feature map,
and [`.claude/architecture/features.md`](.claude/architecture/features.md) for a feature-to-file
lookup table.

```
apps/
  api/          NestJS backend — the notification engine (implemented, Phase 1)
  dashboard/    Customer control plane — scaffolded with Vite + React, not started (note: CLAUDE.md
                and docs/system-design.md still say "Next.js"; the actual scaffold is Vite — flagged,
                not yet reconciled)
  widget/       Embeddable notification bell (not started)
packages/
  sdk/          Node.js SDK (placeholder class only)
  types/        Shared TypeScript types
  database/     Prisma schema, migrations, seed script
```
