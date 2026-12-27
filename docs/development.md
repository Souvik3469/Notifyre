# Local development

Everything needed to run Notifyre on your own machine, and how the pieces fit together once it's
running. The [root README](../README.md) has the short version; the production setup is in
[`deployment.md`](deployment.md), and testing (automated and by hand) is in
[`testing.md`](testing.md).

## Prerequisites

- Node.js 24 — what CI, Render and Vercel run. The apps themselves start on 20.19+, but two API
  test suites (`email.provider`, `notification.worker`) load an ESM-only dependency through Jest,
  which needs 24 (see the comment in `.github/workflows/ci.yml`).
- Docker Desktop (for local Postgres + Redis) — the **app**, not just the CLI, needs to be running.
  `docker compose` commands fail with `Cannot connect to the Docker daemon` if Docker Desktop itself
  isn't open, even if it's installed.
- npm (this repo uses npm workspaces, not pnpm)

---

## Setup

```bash
# 0. Make sure Docker Desktop is actually running (not just installed)
docker info
# If that errors with "Cannot connect to the Docker daemon at unix:///...", open the Docker
# Desktop app first (macOS: `open -a Docker`) and wait ~10-20s for it to finish starting, then
# re-run `docker info` until it succeeds before continuing.

# 1. Install dependencies
npm install

# 2. Start infra — Postgres on localhost:5433, Redis on localhost:6379
#    (Postgres is on 5433, not 5432, in case you already have a native Postgres
#    running locally — check with `lsof -i :5432` if you're not sure.)
docker compose up -d

# Confirm both containers report "healthy" before moving on — the healthcheck matters,
# a container can show "Up" before Postgres/Redis inside it can actually accept connections:
docker compose ps

# 3. Generate the Prisma client
npm run db:generate

# 4. Apply migrations (first run only — the migration is already committed)
npm run db:migrate

# 5. Get an API key — either works:
npm run db:seed
# → prints: API Key (copy this, it will not be shown again): nfy_test_...
# (writes straight to the DB via Prisma, so this bypasses login entirely — good for a quick key
# without going through the dashboard)
#
# ...or sign up for real once the API is running (step 6), then create a project as that user:
#   curl -c cookies.txt -X POST http://localhost:3001/v1/auth/signup \
#     -H "Content-Type: application/json" \
#     -d '{"email":"you@example.com","password":"a-strong-password","name":"You"}'
#   curl -b cookies.txt -X POST http://localhost:3001/v1/projects \
#     -H "Content-Type: application/json" \
#     -d '{"name":"My Project"}'

# 6. Start the API
cd apps/api && npm run dev
# → Notifyre API running on http://localhost:3001
# → API docs (Swagger) at http://localhost:3001/docs

# 7. Start the dashboard (in a separate terminal, API from step 6 still running)
cd apps/dashboard && npm run dev
# → Vite dev server on http://localhost:3000
# Its dev server proxies /api/* to http://localhost:3001 (see vite.config.ts), so the browser only
# ever talks to one origin — no CORS_ORIGINS config needed for local dev, and the session cookie
# just works. Open http://localhost:3000/login — sign up fresh, or log in with the account step 5's
# curl example created.
```

Day to day, only steps 0, 2, 6, and 7 are needed — 3–5 are one-time, or repeat step 3 whenever
`packages/database`'s schema changes.

To stop: `Ctrl+C` both the API and the dashboard, then `docker compose down` (add `-v` only if you
want to wipe the DB/Redis volumes — you'll need to redo steps 4–5 afterward if you do).

**Port already in use?** If `npm run dev` fails with `EADDRINUSE` on 3001 (api) or 3000 (dashboard),
something else (often a leftover `nest start --watch` or `vite` from a previous session) is still
bound to it — Vite itself won't error, it silently picks the next free port instead, which still
works fine (the proxy config is same regardless of what port Vite itself lands on), but isn't what
you asked for:
```bash
lsof -i :3001             # or :3000 — find the PID
kill -9 <PID>              # or: lsof -ti :3001 | xargs kill -9
```

---

## Environment variables — where each one actually comes from

There are **two different env-loading mechanisms** depending on whether you're local or in CI:

| Context | Mechanism |
|---|---|
| **Local dev** | One real file: `/Notifyre/.env` (gitignored). `apps/api/.env` and `packages/database/.env` are **symlinks** to it (`../../.env`) — NestJS's `ConfigModule` and the Prisma CLI each only look for `.env` in their own working directory, so without the symlinks neither would see it. |
| **CI** | No `.env` file exists at all. Every variable is set directly in `.github/workflows/ci.yml`'s `env:` block, which becomes real `process.env` for every step — `ConfigModule` and Prisma read `process.env` regardless of whether a `.env` file put it there. |

Full variable list and who actually reads each one:

| Variable | Read by | Local value | CI value |
|---|---|---|---|
| `DATABASE_URL` | Prisma (client + CLI) | `postgresql://notifyre:notifyre_dev@localhost:5433/notifyre` | same, but port **5432** (CI has no local-Postgres conflict to dodge) |
| `REDIS_URL` | `RedisModule`, `BullModule`, `CacheModule` (Keyv) | `redis://localhost:6379` | `redis://localhost:6379` |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | `JwtModule` (widget tokens) | placeholder | CI placeholder |
| `API_PORT` | `main.ts` | `3001` | `3001` (unused — CI never boots the server, only runs tests) |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | `EmailProvider` | placeholder → email sends fail on purpose (see the Advanced folder in [`testing.md`](testing.md)) | same placeholder |
| `CORS_ORIGINS` | `main.ts` | dashboard origin | unused in CI |
| `NODE_ROLE`, `API_KEY_SECRET` | read into config, **used nowhere else** | required to boot (dead config) — don't spend test time on them | same |
| `SESSION_SECRET` | `cookie-parser` (signs the `notifyre_session` cookie), `AuthService`/`SessionGuard` (session lookups depend on the signature verifying) | placeholder, ≥32 chars | CI placeholder — added 2026-08-22 when a missing value here first broke CI (see `docs/decision-log.md`) |
| `DIGEST_INTERVAL_SECONDS` | `digest-scheduler.service.ts` (direct `process.env`) — the digest window length: a summary goes out at the end of the window in which its group's first item was deferred | unset → defaults to 300 (5 min); lower it (e.g. 15) to actually see a digest fire during a demo | unused — no test waits for a window to close |
| `DASHBOARD_URL` | `AuthController` (⚠️ 2026-08-30: no longer dead config — every Google-login redirect, success or failure, targets this URL) | `http://localhost:3000`, defaults to it if unset | unused — no test exercises the Google login redirect target |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | `AuthService` (⚠️ added 2026-08-30) | optional — unset means `GET /v1/auth/google` redirects with `?error=google_not_configured` instead of failing to boot, same pattern as `RESEND_API_KEY` | unset — no e2e test exercises a real Google exchange, only the "not configured"/"cancelled" redirect paths |

---

## Architecture — how the pieces actually connect

```
npm run dev (apps/api)
  → main.ts: cookie-parser (signs notifyre_session) → ValidationPipe → Socket.io adapter → CORS
             (credentials: true, for the cookie) → Swagger (Bearer + cookie auth schemes) → listen(3001)
  → app.module.ts boots infra FIRST, then GuardsModule, then feature modules:
      RedisModule ─┬─→ BullModule (queue backend)
                   ├─→ CacheModule (Keyv + @keyv/redis — auth cache, dedup, rate-limit, prefs cache)
                   └─→ NotificationsGateway (raw ioredis .duplicate() for pub/sub, separate from the above)
      JwtModule (global) → used by WidgetService (mint) + NotificationsGateway (verify)
      GuardsModule (@Global) → registers ApiKeyGuard/SessionGuard/ApiKeyOrSessionGuard as DI providers
      Feature modules: Auth, Notifications, Projects, Templates, Preferences, Widget, Analytics,
                        Digest, Status, Providers, Workers, Websocket
```

**`prisma` (from `@notifyre/database`) is a bare singleton, not a NestJS-injected provider.** Every
service does `import { prisma } from '@notifyre/database'` and calls it directly — it isn't in any
module's `providers` array. That's why `ApiKeyGuard`, `NotificationsGateway`, and every
`*.service.ts` can all reach the DB without threading Prisma through constructors. The trade-off:
it's outside Nest's lifecycle, which is exactly why `NotificationsGateway` needs its own
`onModuleDestroy` to close its Redis subscriber, and the e2e test's teardown manually calls
`prisma.$disconnect()` — `app.close()` doesn't know about either of them.

**A request's real path**, using `POST /v1/notifications` as the concrete example:
```
1. ApiKeyOrSessionGuard: an Authorization header → delegates to ApiKeyGuard (SHA-256 hash the
   bearer token → check Redis auth:apikey:{hash}, 5min TTL → cache miss → prisma.apiKey.findUnique
   → attach req.project → cache it); no header → delegates to SessionGuard instead, then resolves
   req.project from the session's active-project pointer (falls back to the account's first
   project) — the SDK/curl path and the dashboard's session-cookie path both end up at the same
   req.project, never both checked on one request
2. RateLimitGuard: sliding-window Lua script on ratelimit:global:{projectId}, 100 per any 60s
3. Controller: ValidationPipe validates SendNotificationDto (whitelist, forbid unknown fields)
4. NotificationsService.send():
   - dedup check: Redis get nfy:dedup:{projectId}:{idempotencyKey}
   - prisma.notification.create() → status QUEUED
   - notificationQueue.add() → BullMQ job in Redis
   - returns 202 immediately — everything below happens async
5. NotificationWorker.process() picks up the job:
   - RoutingService.resolve() — checks UserPreference (cached 5min under prefs:{projectId}:{userId}:{type})
   - ProviderFactory.getProvider(channel) → EmailProvider or InAppProvider
   - DeliveryService.log() writes a delivery_logs row at SENDING, then DELIVERED/FAILED
6. If channel = inapp: InAppProvider publishes to Redis pub/sub channel notify:{projectId}:{userId}
   → NotificationsGateway (subscribed to notify:* since boot) → Socket.io room room:{projectId}:{userId}
```
That's also exactly the data **Analytics** reads back out of (`delivery_logs`) and what
**`mark_read`** writes into (`notifications.read_at`).

---

## Docker — what's actually running

```
docker-compose.yml → 2 services, both with healthchecks so `docker compose up -d` doesn't
report "running" before they can actually accept connections:
  postgres:16-alpine   → host 5433 → container 5432
  redis:7-alpine       → host 6379 → container 6379
```
No app containers — `apps/api` runs on the host via `npm run dev`, not in Docker. That's a
deliberate scope choice (this is dev infra, not a prod deployment setup) — `docs/system-design.md`'s
deployment section (and the full runbook, `docs/deployment.md`) describes the actual production
target (Render for `apps/api`, finalized 2026-08-26 — Railway was the initial pick, reconsidered
the same day — and live since 2026-08-30), separate from this local compose file.

**Why local Postgres is on 5433, not 5432:** a native (non-Docker) Postgres was already running on
this Mac on 5432 for something unrelated. `docker-compose.yml` remaps `5433:5432` so the container
doesn't fight it. CI has no such conflict, so its Postgres service uses the real default `5432` —
that's not an inconsistency, it's two different machines with two different constraints.

---

## CI/CD — exact breakdown of `.github/workflows/ci.yml`

```yaml
on: push to main, and every PR                    # runs on every push/PR, not just merges

jobs:
  api:                                             # needs real infra — its own job
    services:
      postgres  (5432, health-checked before steps run)
      redis     (6379, health-checked before steps run)
    env: { DATABASE_URL, REDIS_URL, JWT_SECRET, ... }  # real process.env for every step below
    steps:
      1. checkout
      2. setup-node@24, cache: npm             # 24, not 20 — Jest needs it for an ESM-only dep
      3. npm ci                                # clean install from package-lock.json
      4. build @notifyre/types + @notifyre/database   # packages/*/dist — see below
      5. prisma migrate deploy                 # non-interactive (unlike `migrate dev`, no prompt)
      6. npm run lint --workspace=@notifyre/api
      7. npm test --workspace=@notifyre/api           # 272 unit tests, mocked prisma
      8. npm run test:e2e --workspace=@notifyre/api   # 28 e2e tests, REAL postgres+redis services

  sdk-widget-dashboard:                     # no real infra needed — runs in parallel with `api`
    steps:
      1-3. checkout / setup-node / npm ci (same as above)
      4. npm test --workspace=@notifyre/sdk           # 24 tests, mocked fetch
      5. npm run build --workspace=@notifyre/sdk
      6. npm test --workspace=@notifyre/mcp           # 118 tests, real MCP client, in-memory transport
      7. npm run build --workspace=@notifyre/mcp
      8. npm test --workspace=@notifyre/widget         # 48 tests, jsdom, mocked socket.io-client
      9. npm run typecheck --workspace=@notifyre/widget
      10. npm run build --workspace=@notifyre/widget
      11. npm test --workspace=@notifyre/dashboard     # 131 tests, Vitest + jsdom
      12. npm run build --workspace=@notifyre/dashboard
```
`api`'s step 4 exists because `packages/database`'s `main` field points at compiled `dist/`, not raw
`.ts` — without building it first, `apps/api` can't `require()` it. Step 5 uses `migrate deploy`
specifically because `migrate dev` prompts for a migration name interactively and hangs forever in a
non-interactive CI shell. `sdk-widget-dashboard` is a separate job (not more steps in `api`)
specifically so it isn't gated behind Postgres/Redis health checks it doesn't need — all four
suites are fully mocked (renamed from `sdk-and-widget` when the dashboard's Vitest suite was added,
Phase 3, 2026-08-17; the MCP steps were added 2026-10-27, after the SDK build because MCP's tests
resolve `@notifyre/sdk` through its built `dist/`).
