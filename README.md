# Notifyre

Notification infrastructure as a service — one API call, and Notifyre routes it to the right
channel (email, in-app, push, SMS), with queuing, retries, dedup, preference-aware routing, and
delivery tracking. See `.claude/CLAUDE.md` for the full product context, and `docs/` for the Phase 0
design artifacts (PRD, system design, DB schema, API contract). For *why* the implementation
diverged from those original designs — and when — see
[`docs/decision-log.md`](docs/decision-log.md). Released version history for `apps/api` +
`apps/dashboard` (versioned/tagged together) lives in [`CHANGELOG.md`](CHANGELOG.md) — currently
**v1.5.0**; `packages/sdk` is versioned independently (see the CHANGELOG's own header for why).

**Status:** Phases 0–3 are complete and the app is deployed and live (Render + Vercel + Neon +
Upstash — see the deployment note below). Phase 4 (Launch & Positioning) isn't planned; see the
roadmap notes in `docs/decision-log.md` for what's deliberately parked.

**Phase 1 — Foundation & Core Engine, complete.** Notifications,
Projects/API-keys (self-service — see below), Templates, User Preferences, Widget Auth, and
Analytics are all implemented and tested (186 unit tests today + a real 19-test e2e suite + a
30-request/51-assertion Postman/Newman run, CI on every push). See `docs/api-contract.md` for the
full picture.

**Phase 2 — Product Surfaces, complete.** The Node.js SDK (`packages/sdk`) is built and tested —
a full typed client (`Notifyre` class, one resource per module: `notifications`, `templates`,
`preferences`, `projects`, `widget`, `analytics`), retry-with-backoff on network errors/5xx/429.
The embeddable widget (`apps/widget`) is built and tested — a single `<script>`-tag bundle
(15.5KB gzipped — ⚠️ a touch over `coding.md`'s 15KB target since the preference center was added,
see `docs/decision-log.md`'s 2026-08-15 entry) exposing
`window.NotifyreWidget.initNotifyre({ userId, token })`: a real-time notification bell plus an
embedded preference center (email/in-app channel toggles) over the same WebSocket connection. The
dashboard (`apps/dashboard`) has every planned screen built and verified against the real API
in a real browser: login/create-project, notifications (list + detail), analytics (stat cards +
a delivery-over-time chart), templates (list + create/edit/delete, with a live `{{variable}}`
substitution preview), preferences (look up a userId, edit/add/remove per-type-per-channel rules),
and settings (list/create/revoke API keys).

**Phase 3 — Polish & Hardening, complete.** Scoped down from the original plan to what actually
serves a deployable demo, not full feature completeness — see `docs/decision-log.md`'s 2026-08-17
entries for the reasoning and the full list of what got cut (push, SMS, webhooks, team roles)
versus what got built:
- `apps/dashboard` has a real Vitest test suite (29 tests at the time — now 131, see the testing
  section below) — before this it had none.
- **Scheduled/delayed sends**: `POST /v1/notifications` takes an optional `scheduledAt` (ISO 8601);
  `Notification.scheduledAt` had existed in the schema since Phase 0 but was never wired up until
  now. Delivery is delayed via BullMQ's own `delay` job option — no separate scheduler needed.
- **Digest/batching**: set a preference's `frequency` to `DIGEST` (new field, alongside the
  existing `enabled`) and that channel's notifications get batched into one periodic summary
  instead of sent individually. A real `@nestjs/schedule` interval (`DIGEST_INTERVAL_SECONDS`, 5
  min default) drives the grouping; a BullMQ worker builds and sends each summary. Verified live:
  3 individual notifications stayed queued, then arrived as one combined "3 new order.shipped
  updates" notification once the interval ticked.
- **Project rename**: `PATCH /v1/projects/:projectId`, surfaced as a "Project name" field at the
  top of the dashboard's Settings screen — the nav header updates immediately on save, not just
  after a reload.
- **Public status page**: `GET /v1/status` (no auth, same category as `/health`) checks Postgres
  and Redis in parallel and reports `operational`/`degraded`; `/status` in the dashboard polls it
  every 10s and is reachable without connecting a project at all.
- **Deployed-build identity**: `GET /health` (no auth, no database or Redis call) returns the
  running API's `version`, git `commit`, `startedAt` and `uptimeSeconds`. The dashboard bakes its
  own version and commit into the bundle at build time and shows both builds at the bottom of
  `/status`, so "did my push actually go live?" is answerable without opening a platform dashboard.
  The commit is the load-bearing field — a version number only moves when it is deliberately
  bumped. Also on `window.__NOTIFYRE_BUILD__` for a quick console check from any page.

**Real dashboard auth, added pre-deployment (2026-08-18).** The dashboard used to "authenticate" by
having someone paste a project's raw API key into `localStorage` — the same secret used for the
programmatic notification API also doubled as the only way into the control plane, and
`POST /v1/projects` was fully public/anonymous. Both are gone: `/login` is a real email+password
signup/login page, sessions are opaque Redis-backed tokens in a signed httpOnly cookie (not a
library like Better Auth — see `docs/decision-log.md`'s 2026-08-18 entry for why hand-rolled), and
creating a project now requires being logged in. This is a deliberate breaking change to the SDK's
public surface: `Notifyre.createProject()`, `ProjectsResource.rename()`, and `ApiKeysResource` are
removed, since a server-to-server SDK can't hold a browser session cookie — project/key
self-management is dashboard-only now. `GET /v1/projects/me` stays API-key-authed for the SDK to
resolve which project its key belongs to. See `docs/api-contract.md`'s Authentication and
"Projects & API Keys" sections.

**Multi-project switcher, added 2026-08-21.** A user can always create more than one project — the
DB never blocked it — but until now the dashboard only ever showed the first one, since
`GET /v1/auth/me` and `ApiKeyOrSessionGuard` both hard-coded "first-owned project" server-side.
Closed with a session-scoped "active project" pointer stored in Redis alongside the session token
itself (never a client-supplied header), switchable via a new `POST /v1/auth/switch-project` that
re-verifies real ownership before persisting the choice. The nav header's project name became a
`<select>` plus a "+ New" inline create form. This also surfaced a real gap in the dashboard's own
query caching: Notifications/Templates/Analytics/Preferences had no project scoping in their
TanStack Query keys at all (never needed one before), which would have shown a previous project's
cached data — or, for preferences specifically, another project's data under a coincidentally-reused
end-user ID — after a switch. Fixed alongside the switcher itself.

**v1.0.0 tagged 2026-08-24** — first tagged release, covering everything through Phase 3. **v1.1.0
the same day** added dashboard dark mode (toggle in the nav header, `localStorage`-persisted, no
flash of the wrong theme on load) plus a shared `components/ui/` kit (Button, Input, Select, Table,
Card, Badge) that every route now builds on instead of duplicating inline Tailwind classes —
presentation-only, no API changes. **v1.1.1 and v1.1.2 (both 2026-08-26)** fixed three things found
while planning and writing up the actual production deployment (Render for `apps/api`, Neon for
Postgres, Upstash for Redis, Vercel for the dashboard + widget bundle — no custom domain
purchased, see [`docs/deployment.md`](docs/deployment.md) for the full runbook): a missing
`trust proxy` config that would've broken per-IP rate limiting behind Render's reverse proxy, the
session cookie's `SameSite`, now environment-conditional (`None` in production, since the
dashboard and api land on unrelated free-tier domains with no shared root domain for `Lax` to rely
on), and `main.ts` not reading the platform-injected `PORT` env var Render requires the app to
bind to. See [`CHANGELOG.md`](CHANGELOG.md) for the full entries and `docs/decision-log.md`'s
2026-08-24 and 2026-08-26 entries for the reasoning.

**v1.2.0 (2026-08-30)** added a public marketing landing page at `/` — previously the root URL
redirected straight to `/login` with no public-facing page at all. Logged-in visitors still landed
on `/notifications` at this point, and only a logged-out visit to `/` saw the new page (⚠️ that half
was reversed in v1.4.0 below — `/` renders the landing page unconditionally now). Hero, code
snippet, feature grid, how-it-works, final CTA, built on the existing `components/ui/` kit and
`index.css` tokens with no new design system and no fabricated social proof. **v1.2.1, same day**,
fixed a real regression the first verification pass missed: `api-client.ts`'s 401 interceptor was
force-redirecting *any* 401 (including the expected one from `/auth/me` on a public page) to
`/login`, so the new landing page never actually rendered for a logged-out visitor — it bounced
immediately. The same bug had silently affected `/status` the whole time.

**v1.3.0 (2026-08-30)** added Google OAuth login — "Continue with Google" on `/login`, a
hand-rolled redirect flow with no OAuth library (same philosophy as the rest of this app's auth),
auto-linking to an existing account by email or creating one. See `docs/decision-log.md`'s
2026-08-30 entry for the account-linking/rate-limiting decisions and the real bug it surfaced along
the way (adding `IpRateLimitGuard` to the new redirect endpoint shared signup's rate-limit budget
and broke the e2e suite's own signup tests — fixed by leaving it unguarded, see
`security-audit.md`'s finding #15 for why).

**v1.3.1, same day** — the first real Google login attempt 400'd: Google's actual callback carries
extra query params (`iss`, `scope`, `authuser`, `prompt`) beyond `code`/`state`/`error`, which the
global `ValidationPipe`'s `forbidNonWhitelisted: true` rejected outright. Fixed by reading
`code`/`state`/`error` as three separate primitive-typed `@Query(key)` params instead of one
whole-object DTO — a primitive-typed query param skips class-validator entirely, so nothing
whitelist-checks it. (A first attempt used a method-level `@UsePipes` override, which didn't
actually work — Nest composes pipes rather than letting a route-level one replace the global one;
the e2e suite's own tests never exercised the failing case, so the broken fix looked green. See
`docs/decision-log.md`'s 2026-08-30 "correction" entry.)

**v1.4.0, same day** — a profile menu (avatar + name, opening to reveal email and "Log out")
replaced the plain "Log out" text button, so a successful login is visible at a glance instead of
only inferable from the login form's absence. The "Notifyre" wordmark now links to `/`, and `/`
renders the landing page unconditionally — reversing the earlier "logged-in visit to `/` still
lands on `/notifications`" behavior so the logo actually shows the landing page rather than
bouncing straight back into the app. See `docs/decision-log.md`'s 2026-08-30 "Visible login state"
entry.

**v1.4.1, next day** — the v1.4.0 reversal above had a real side effect: Google's OAuth callback
redirected to the bare dashboard root on success, which now shows the landing page (with its own
"Log in" CTA) even to an already-logged-in visitor — a fresh login looked like it hadn't worked.
Fixed the redirect target (`/notifications`, matching the email/password flow), then closed the
same failure mode everywhere else it could recur: the landing page's CTAs now check real auth
state, and `/login` redirects away if a session already exists instead of showing the form again.
Added this codebase's first controller-level unit test (`auth.controller.spec.ts`) plus dashboard
component tests for both pages, so this exact class of bug has real regression coverage. See
`docs/decision-log.md`'s 2026-08-31 entry.

**v1.4.2, same day** — a minor visual fix: the nav header's `justify-between` let the gap between
"Settings" and "Status" shrink to nothing at narrower viewport widths. Replaced with `gap-8` on the
row plus `ml-auto` on the utility group, guaranteeing a minimum gap while still hugging the right
edge when there's room.

**v1.4.3, same day** — the first real Google login attempt against the deployed (Render) backend
failed with `?error=unauthorized`, and there was no way to tell why: every Google OAuth failure
path — invalid state, a rejected token exchange, a failed userinfo fetch, an unverified email, or
a genuinely unexpected error — was caught and turned straight into a redirect with zero
server-side trace. Added logging to every one of those paths; the token-exchange/userinfo
failures log Google's own `{error, error_description}` body plus the configured `redirect_uri`
(safe — never our client secret or a real token), which is exactly what would have told a wrong
`GOOGLE_CLIENT_SECRET` (the actual root cause, found by the user checking Render's env vars)
apart from a redirect-URI mismatch or an expired code. New test coverage for the userinfo-failure
path, which had none before.

**v1.4.4 (2026-09-08)** — found while actually using the deployed product: clicking "New" in the nav's
project switcher pushed the header off the right edge of the screen. The create form rendered
inline next to the project `<select>`, so opening it added an input plus two buttons to a row that
had no room for them. Rebuilt as an anchored popover (the pattern the profile menu already used),
so the header's width no longer depends on this component's state; closes on Escape or an outside
click. First test coverage for the switcher, including the open/create/close flow.

**v1.4.5 (2026-09-11)** — Upstash emailed that Redis had hit its 500,000-command monthly free
tier, with two users and essentially no traffic. It wasn't users: BullMQ's stock settings make an
idle worker re-poll every 5 seconds, and this app runs two of them (notification + digest) in one
always-on service — **220 Redis commands/minute measured at complete idle, ~9.5M/month**. Tuned
`drainDelay`/`stalledInterval` (`apps/api/src/workers/worker-tuning.ts`) and re-measured at 8.0/min,
~346k/month (⚠️ that figure was wrong — the window was too short to catch the stalled scan; the real
cost at those settings was ~487k/month, corrected in v1.4.6 below). Raising the idle poll interval
costs nothing in job latency — enqueueing wakes a
blocked worker via the queue's marker key (measured 0.20s end-to-end against a worker sitting in a
120s block). UptimeRobot's keep-alive turns out to be free in Redis terms (Upstash doesn't bill
`PING`) but is what keeps the polling running 24/7. See `docs/decision-log.md`'s 2026-09-11 entry.

**v1.4.6 (2026-09-20)** — a real production outage, worth reading as a case study. Upstash hit
the Redis quota above and started *rejecting commands* (not refusing connections — the socket
stayed healthy). BullMQ only applies its retry backoff to connection errors, so a quota
`ReplyError` took the no-delay path and the workers spun at **~768 errors/second**, pushing
~900 MB/hour outbound. That exhausted Render's 5 GB bandwidth allowance in ~44 hours and got the
API **suspended** — one provider's quota taking the service down via a second provider's billing,
with no user traffic involved at all. Fixed with a circuit breaker on the worker error event
(768/sec → 0.03/sec, verified against a reproduction using a Redis ACL user denied `evalsha`),
plus tighter polling (idle cost now **3.9 commands/min ≈ 167k/month**, a third of the tier). Also
corrects the v1.4.5 figure: that config was ~487k/month, not the ~346k originally published. Full
write-up in `docs/decision-log.md`'s 2026-09-20 entry.

**Resolved 2026-10-01** after ~12.5 days of downtime — the quotas reset on the UTC month boundary
and the fixes were verified against the live deployment: version `1.4.6` serving, billable Redis
reads/writes working (checked with a real operation, not `PING` — Upstash doesn't bill `PING`, so
a healthy ping proves nothing), and idle cost down to **1.7 commands/min, ~6.8% of the daily
allowance**, versus the old code's pace of burning the entire monthly quota in 1.6 days. See
`decision-log.md`'s 2026-10-01 entry for the verification and what's still open (chiefly: there is
still no monitoring — both incidents were found via a provider's email).

**Live** at [`notifyre.vercel.app`](https://notifyre.vercel.app) (`apps/dashboard` + the widget
bundle) against [`notifyre-api.onrender.com`](https://notifyre-api.onrender.com) (`apps/api`), with
Neon (Postgres) and Upstash (Redis) behind it — see [`docs/deployment.md`](docs/deployment.md) for
the runbook. Verified 2026-09-09: `/v1/status` reports `operational` with both database and Redis
`up`, CORS allows the Vercel origin, the deployed dashboard bundle points at the Render API, and
the widget bundle serves from Vercel. Real email+password *and* Google logins have both been driven
end to end against it. The one thing still not formally re-run there is the full
send-a-notification-and-confirm-delivery smoke test (`deployment.md`'s section 6), which would write
to the production database. See the roadmap notes in `docs/decision-log.md` for what's
deliberately parked for later
(push/SMS/webhooks/team roles, email verification, forgot-password, the dependency security audit).

**MCP server for LLM agents, added 2026-10-27.** `packages/mcp` is a stdio
[Model Context Protocol](https://modelcontextprotocol.io) server that lets an agent (Claude Desktop,
Claude Code, any MCP client) drive Notifyre through eight tools: send a notification, check its
delivery timeline, list notifications, read/update an end user's preferences, discover and inspect
templates, and read delivery analytics. It is deliberately not a pass-through — every API failure
is rewritten as an instruction a model can act on (retryable vs terminal stated explicitly), retries
are deduplicated by a derived idempotency key, and the send tool has no channel override, so a send
through it can never force a channel past an end user's preferences. That much is enforced; not
re-enabling an opted-out channel, and not switching `type` or `userId` to sidestep a rule, are
instructions in the tool descriptions rather than enforced. Credential-minting and project-configuration routes are
excluded on purpose. Validated end to end against the local stack over real stdio, which also
surfaced two existing API defects (an explicit idempotency key replayed after 24h is a permanent
500; the notification list's `status` filter is case-sensitive and matched nothing — worked
around in the tool). Config + quickstart:
[`packages/mcp/README.md`](packages/mcp/README.md). Tool reference written for a machine reader:
[`docs/mcp.md`](docs/mcp.md). The design and what it got wrong before it was built:
[`docs/mcp-design.md`](docs/mcp-design.md), and `docs/decision-log.md`'s 2026-10-27 entry.

**Landing page quickstart + SDK defaults, 2026-11-02.** The landing page now shows *how* to use
Notifyre, not just what it does: a six-step quickstart (API key → send → embed the bell →
preferences → templates → delivery status), each step a copyable example with Node.js/cURL tabs,
plus an "Agents" section for the MCP server. It replaced the page's only code sample, which used a
constructor that doesn't exist, omitted the required `idempotencyKey`, and passed a `channels`
override that bypasses preferences; the new spec walks every snippet and fails on any of those.
Building it also surfaced that the SDK and the widget defaulted to `api.notifyre.dev`, a domain
that was never registered — both now default to the live API. Unreleased in `CHANGELOG.md`; the
reasoning, and one gap found but not fixed (email can't currently be reached while respecting
preferences), is in `docs/decision-log.md`'s 2026-11-02 entry.

---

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
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | `EmailProvider` | placeholder → email sends fail on purpose (see the Advanced test case below) | same placeholder |
| `CORS_ORIGINS` | `main.ts` | dashboard origin | unused in CI |
| `NODE_ROLE`, `API_KEY_SECRET` | read into config, **used nowhere else** | required to boot (dead config) — don't spend test time on them | same |
| `SESSION_SECRET` | `cookie-parser` (signs the `notifyre_session` cookie), `AuthService`/`SessionGuard` (session lookups depend on the signature verifying) | placeholder, ≥32 chars | CI placeholder — added 2026-08-22 when a missing value here first broke CI (see `docs/decision-log.md`) |
| `DIGEST_INTERVAL_SECONDS` | `digest-scheduler.service.ts` (direct `process.env`, not `ConfigService`) | unset → defaults to 300 (5 min); lower it (e.g. 15) to actually see a digest fire during a demo | unused — no test waits on the scheduler's own tick |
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
2. RateLimitGuard: Redis INCR on ratelimit:global:{projectId}:{windowStart}, 100/min cap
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
6. If channel = inapp: InAppProvider publishes to Redis pub/sub channel notify:{userId}
   → NotificationsGateway (subscribed to notify:* since boot) → Socket.io room room:{userId}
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
      7. npm test --workspace=@notifyre/api           # 186 unit tests, mocked prisma
      8. npm run test:e2e --workspace=@notifyre/api   # 19 e2e tests, REAL postgres+redis services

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

---

## Testing it

### Automated
From `apps/api`:
- `npm test` — 186 unit tests across 28 suites (services, guards, providers, the validation-error
  formatter, the security-headers and secret-strength checks added 2026-11-01, `/health`, one
  controller (`auth.controller.ts`, the only one with real branching logic) — mocked DB/Redis)
- `npm run test:e2e` — 19 e2e tests against **real** Postgres + Redis (signup → create-project →
  send-notification flow, signup/login/session/logout, multi-project switching, Google OAuth
  redirect failure paths, auth rejection, validation, templates)

Both also run in CI on every push/PR to `main`.

From `packages/sdk`: `npm test` — 24 unit tests (mocked `fetch`/`HttpClient`) covering every
resource method, URL building, retry/backoff, and error normalization. ⚠️ Down from 28 (2026-08-18)
— `createProject()`, `apiKeys.*`, and `projects.rename()` were removed along with the auth rewrite,
see the note near the top of this file.

From `packages/mcp`: `npm test` — 118 tests across 12 suites. Every tool is driven through a real
MCP `Client` over an in-memory transport with a stubbed SDK client, so input validation and
`outputSchema` checks run exactly as they would for a real agent. See `docs/mcp.md`.

From `apps/widget`: `npm test` — 48 unit tests (jsdom) covering the store, the preferences store,
the socket wrapper (mocked `socket.io-client`), DOM construction (bell/panel/preferences-view,
including that a `<script>`/`<img>` in notification content renders as literal text, never
executes), and the full `initNotifyre()` wiring. `npm run build` produces `dist/notifyre-widget.js`
(single `<script>`-tag bundle, ~15.5KB gzipped — see the note on the embeddable preference center
below); `npm run typecheck` runs `tsc --noEmit`.

**Embeddable preference center** (added 2026-08-15, completing Phase 2's widget scope): a gear
toggle in the bell panel switches to a small view with an on/off toggle per channel that actually
has a provider built (email, in-app — not push/sms, which don't exist yet). It talks to two new
WebSocket events, `get_preferences`/`set_preferences`, rather than the REST preferences endpoints —
the widget only ever holds a short-lived per-user JWT, never a project API key or a session cookie,
so it can't call `GET/PUT /v1/preferences/:userId` (those require `ApiKeyOrSessionGuard` — an API
key or a session, neither of which the widget has). Verified live: the actual built
bundle, loaded via a real `<script>` tag in jsdom, connects a real `socket.io-client` to the real
gateway, opens the preferences view (a real `get_preferences` round trip, defaulting every channel
to enabled), toggles a channel off (a real `set_preferences`), and confirms the change persisted by
calling `GET /v1/preferences/:userId` — a completely separate REST code path — rather than trusting
the socket's own echo. Pushed the gzipped bundle from 14.8KB to 15.5KB, a touch over `coding.md`'s
15KB target; see `docs/decision-log.md`'s 2026-08-15 entry for what was already trimmed (plain
glyphs instead of SVG icons for the in-panel toggle, no push/sms rows) and why the remaining
overage was accepted rather than chased further.

From `apps/dashboard`: `npm test` — 131 Vitest tests (jsdom) across 19 files:
- **Pure logic:** `template-variables`, `error-message`, and `tokens` (the design-token contrast
  gate from the 2026-10-18 redesign).
- **Components:** `protected-route`, `profile-menu`, `project-switcher` (create-form popover,
  2026-09-08), `layout` (the sidebar shell and its drawer), and the `page-header`/`status-chip` UI
  primitives.
- **Pages:** `login-page` and `landing-page` (CTAs and redirects reflect real auth state), plus
  `notifications-page`, `analytics-page` and `template-form-page`.
- **Landing sections:** `hero`, `schematic` and `proof-band` (no fabricated figures; the delivery
  log is labelled as example data), `quickstart-section` (opens every step and tab, and fails on a
  wrong SDK constructor, a send without `idempotencyKey`, or a `channels` override), and
  `agents-section`.

Auth-aware specs use the shared `render-with-providers` helper
(`QueryClientProvider`/`MemoryRouter`/`AuthProvider`, mocking `GET /v1/auth/me`).
`npm run test:watch` for local dev. Added Phase 3 (2026-08-17) — before this, `apps/dashboard` had
no automated tests at all. It briefly dropped to 24 on 2026-08-18, when `auth-storage.spec.ts` was
deleted along with `auth-storage.ts` itself as the dashboard moved to real session-cookie auth.

It was also verified with a real browser (Phase 2, pre-auth-rewrite — see the note above for what
"connect" and "paste an existing key" became on 2026-08-18): `npm run dev` (port 3000) alongside a
running `apps/api`, driven with Playwright through the full connect → create-project →
notifications-list (real seeded data) → notification-detail → analytics flow, separately through
the full templates flow (create with live variable-preview substitution → list → edit, confirmed
prefilled from a real `GET` → update → delete → list empty again), separately through the
preferences flow (load a fresh userId → add a rule → save → full page reload → reload the same
userId and confirm the rule round-tripped through the real API), and separately through the
settings flow across two browser contexts (create/reveal/revoke a key in one; connect via "paste an
existing key" in the other and confirm Settings self-heals its `projectId` via
`GET /v1/projects/me`, showing the same two keys), screenshotted at each step and checked for
console errors (none found on any run). The 2026-08-18 auth rewrite and 2026-08-21 multi-project
switcher were each verified the same way, against the current login/session/switcher flow — see
`.claude/architecture/hld.md`'s `apps/dashboard/` section for those passes' exact steps.

### Manually via Postman
A ready-to-import collection lives at
[`docs/notifyre.postman_collection.json`](docs/notifyre.postman_collection.json) — 30 requests
across 9 folders (Setup, Happy Path, Edge Cases, Projects & API Keys, Templates, Preferences,
Widget, Advanced, Analytics), fully self-bootstrapping (no manual key-pasting — run **`0. Setup`**
first and every other request uses the key/project it captures). ⚠️ Updated 2026-08-22 for the
2026-08-18 auth rewrite: `POST /v1/projects` stopped being an anonymous bootstrap endpoint, so
Setup is now two requests — `0a. Sign up` (establishes a real session cookie via Postman's own
cookie jar) then `0b. Create project` (session-authed, `{name}`-only body). Every request after
that still authenticates the same way as before (`Authorization: Bearer {{apiKey}}`, the Default
Key `0b` captures) — except the Projects & API Keys folder's own-project-management routes, which
moved to session auth in the same rewrite and ride on the leftover cookie instead.

To run the *entire* collection non-interactively and get a pass/fail summary (useful after any
change, to confirm nothing regressed):
```bash
npx --yes newman run docs/notifyre.postman_collection.json
```

### The guided walkthrough — Postman + Prisma Studio + logs, side by side

Open three things at once: **Postman**, a browser tab on `npm run db:studio`, and the terminal
where `npm run dev` is printing logs. Then work through the collection folder by folder:

**Setup** — run `0a. Sign up` then `0b. Create project` once. Check **`users`**: a new row with a
real bcrypt `password_hash` (cost 12 — this is a real account now, not a placeholder). Check
**`projects`**: `mode = 'test'`, `owner_id` pointing at that user. Check **`api_keys`**: `key_hash`
is a SHA-256 hex string, never the raw key Postman captured — that's `ApiKeyGuard`'s (and, for the
session-authed routes, `SessionGuard`'s) whole point.

**Happy Path** —
1. `1. Send notification` → `202`. Check `notifications` immediately: already a row, `status =
   QUEUED`. Proves the response returned *before* delivery happened.
2. Watch the API log for `NotificationsService — Notification <id> queued...`, then refresh the
   `notifications` row: `SENDING` → `DELIVERED` within ~1s.
3. Check **`delivery_logs`** — two rows for this one notification (`SENDING`, then `DELIVERED`,
   `channel = inapp`, `provider = socket`). This is `DeliveryService.log()` firing on each state
   transition.
4. `2. List` / `3. Get by id` → API's `status` field is lowercase (`"delivered"`) while the raw DB
   row is uppercase (`DELIVERED`) — that mapping is deliberate, done in `notifications.service.ts`.

**Edge Cases** — no DB cross-check needed, all rejections never reach Prisma. Worth a glance after
`4. Duplicate idempotencyKey`: `notifications` row count is still **one**, confirming dedup
prevented a second insert rather than just hiding it in the response.

**Projects & API Keys** — after `12. Create an additional API key`, `api_keys` has two rows, same
`project_id`. After `13. Revoke that key`, that row's `revoked_at` is now set — **not deleted**
(matches "rotate by creating new + invalidating old, never modifying in place," applied to
revocation too). `14. Cross-project access is forbidden` has nothing to check in Studio — no row is created or
changed, `ProjectsService.assertOwnership()` just looks the project up and compares `ownerId`.

**Templates** — after `15. Create a template`, check `templates`: `email_html` is stored **raw**,
exactly as sent (`<p>Hi {{firstName}}...`). Sanitization happens at *render* time, not storage —
you can't observe the sanitized output in Studio (it only exists transiently inside
`EmailProvider.send()`), but `email.provider.spec.ts`'s 5 tests prove it strips `<script>` tags.
After `20a.`, check `notifications`: `template_id` is set on that row — which is exactly what makes
`20b.`'s delete attempt return `409` (`prisma.notification.count({ where: { templateId }})` finds it
in use).

**Preferences** — after `21. Set preferences`, `user_preferences` has two new rows for
`usr_postman_test`. Optionally go further: send a fresh notification for that user with
`type: "order.shipped"` and no `channels` override (so preference routing actually applies) — since
you just disabled `order.shipped`/`email`, the resulting `channelsResolved` should exclude `email`.

**Widget** — Postman only gets you the JWT. To see real delivery:
```js
const { io } = require('socket.io-client')
const socket = io('http://localhost:3001/widget', { auth: { token: '<paste the token>' } })
socket.on('notification', console.log)
```
Send a fresh notification for that same `userId` via Postman and watch the event arrive live — this
hop (`notify:{userId}` → Redis pub/sub → `NotificationsGateway` → Socket.io room) never touches
Postgres at all.

The same socket also drives the widget's embeddable preference center — try it right after the
snippet above:
```js
socket.emit('get_preferences')
socket.on('preferences', console.log) // { preferences: [] } if you haven't set any yet
socket.emit('set_preferences', { preferences: [{ notificationType: '*', channel: 'email', enabled: false }] })
// logs the fresh { preferences: [...] } again — the server always echoes its own post-write view
```
Unlike `mark_read`, this *does* touch Postgres — check `user_preferences` in Studio and you'll see
the same row `21. Set preferences` (Preferences folder) would have created via the REST endpoint.
That's deliberate: the widget can't call `GET/PUT /v1/preferences/:userId` directly (those require
a project API key or a session, via `ApiKeyOrSessionGuard`, and the widget only ever holds this
per-user JWT), so
`get_preferences`/`set_preferences` exist specifically to give it the same capability scoped to
its own connection.

**Advanced** — after running it, check `delivery_logs`: a `FAILED` row, `channel = email`,
`error_message` populated with Resend's actual rejection (since `RESEND_API_KEY` is a placeholder —
intended failure path, not a bug).

**Analytics** — run these **last**, after everything above. `overview`'s `totals.sent` should
roughly match the total terminal `delivery_logs` rows you've watched accumulate all along. If the
numbers don't line up with what you saw in Studio, that's a real bug worth reporting.

---

## Repo layout

See [`.claude/architecture/hld.md`](.claude/architecture/hld.md) for the full folder-to-feature map,
and [`.claude/architecture/features.md`](.claude/architecture/features.md) for a feature-to-file
lookup table.

```
apps/
  api/          NestJS backend — the notification engine (Phase 1, complete)
  dashboard/    Customer control plane — Vite + React (not Next.js — the original plan changed;
                CLAUDE.md/hld.md/system-design.md are reconciled). Every planned screen built
                and verified: login (real email+password session, not the old connect-with-a-key
                flow), notifications, analytics, templates, preferences, settings
                (Phase 2, complete)
  widget/       Embeddable notification bell + preference center — built and tested (Phase 2, complete)
packages/
  sdk/          Node.js SDK — built and tested (Phase 2, complete)
  mcp/          MCP server (stdio) exposing eight agent tools over the SDK — see docs/mcp.md
  types/        Shared TypeScript types
  database/     Prisma schema, migrations, seed script
```

## License

[AGPL-3.0-only](LICENSE).

The network clause (§13) is the reason for this choice over MIT: Notifyre is a service, so the
interesting way to use it is to run it for other people over a network rather than to ship a copy.
Plain GPL would not reach that; AGPL does. Anyone can read, run, self-host, fork and learn from
this, and offering it as a service to others means offering those users the source.

One thing to flag if that ever matters commercially: `packages/sdk` and `apps/widget` are built to
be embedded in *someone else's* application, and AGPL is a hostile licence for code in that
position. Both are `private: true` and unpublished today, so this is theoretical — but publishing
either to npm would be the moment to relicense that package (MIT or Apache-2.0) rather than ship a
client library that imposes copyleft on everyone who installs it.
