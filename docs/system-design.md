# System Design — Notifyre

**Version:** 1.0
**Phase:** 0 — Discovery

> **Implementation status (Phase 1, near complete):** this document describes the target design, written before implementation began. Sections below are annotated inline with ⚠️ where the current code diverges from or hasn't yet reached what's described here. Where no annotation appears, treat the section as still-accurate design intent, not necessarily "already built."

---

## 1. Components Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                         DEVELOPER'S APP                             │
│   notifyre.send({ userId, type, data })   <script> widget tag       │
└──────────────────────┬──────────────────────────┬───────────────────┘
                       │ HTTPS REST API            │ WebSocket (Socket.io)
                       ▼                           ▼
┌──────────────────────────────┐   ┌──────────────────────────────────┐
│        apps/api              │   │       WebSocket Server           │
│  NestJS HTTP Server          │   │  (Socket.io, part of apps/api)   │
│  - ApiKeyGuard / SessionGuard │   │  - Authenticates widget token    │
│    / ApiKeyOrSessionGuard     │   │  - Rooms per userId              │
│  - Rate limit plugin         │   │  - Pushes notification events    │
│  - Route handlers            │   │                                  │
└──────────────┬───────────────┘   └──────────────────────────────────┘
               │                                  ▲
               │ enqueue job                      │ Redis Pub/Sub
               ▼                                  │
┌──────────────────────────────┐                  │
│         BullMQ               │                  │
│   notification.queue         │                  │
│   (backed by Redis)          │                  │
└──────────────┬───────────────┘                  │
               │                                  │
               ▼                                  │
┌──────────────────────────────┐                  │
│     Notification Worker      │──────────────────┘
│  - Fetch user preferences    │  (publishes to Redis channel
│  - Routing decision          │   when in-app channel selected)
│  - Call provider(s)          │
│  - Log delivery state        │
└──────────┬───────────────────┘
           │
    ┌──────┴──────┐
    ▼             ▼
┌───────┐    ┌─────────┐
│ Email │    │  In-App │
│Resend │    │ Redis   │
│  API  │    │ Pub/Sub │
└───────┘    └─────────┘

Supporting Infrastructure:
┌───────────────┐  ┌────────────────────┐  ┌────────────────────┐
│  PostgreSQL   │  │       Redis        │  │    apps/dashboard  │
│  - All models │  │  - Queue backend   │  │  Vite + React      │
│  - Long-term  │  │  - Pref cache      │  │  - Control plane   │
│    storage    │  │  - Rate limiter    │  │  - Analytics       │
│               │  │  - Dedup keys      │  │  - Template editor │
│               │  │  - Pub/Sub         │  │  - Notification log│
└───────────────┘  └────────────────────┘  └────────────────────┘
```

⚠️ **Not shown in the diagram above, added 2026-08-18/2026-08-21 (not in the original Phase 0
design):** a real dashboard-auth subsystem sits inside `apps/api` alongside the route handlers —
`AuthModule` (`POST /v1/auth/{signup,login,logout}`, `GET /v1/auth/me`, `POST
/v1/auth/switch-project`), `SessionGuard` (opaque Redis-backed token in a signed httpOnly cookie),
and `ApiKeyOrSessionGuard` (Notifications/Templates/Preferences/Analytics accept either an API key
or a session, never both on one route). `GuardsModule` (`@Global()`) exists purely so these guards
can be real DI providers, since a guard injecting another guard needs standard Nest DI. Also not
shown: `StatusModule` (`GET /v1/status`, Phase 3 2026-08-17) — a public, unauthenticated route
checking Postgres + Redis in parallel, in the same "no project scope" category as `GET /health`
(added 2026-11-01, same module). `/health` reports the running build's version, git commit and
uptime and deliberately calls neither Postgres nor Redis, so platform probes can poll it without
spending metered Upstash commands; `/v1/status` carries the same block under `build`.

---

## 2. Request Flow — Notification Send (Happy Path)

```
1. Developer calls: POST /v1/notifications
   Headers: Authorization: Bearer nfy_live_xxxx
   Body: { userId, type, data, idempotencyKey, templateId? }

2. ApiKeyGuard
   - Extracts key from header
   - SHA-256 hashes it
   - Looks up hash in Redis cache (5-min TTL)
   - Cache miss: queries DB, caches result
   - Attaches project to request: req.project = { id, name, ... }

3. RateLimitGuard
   - Sliding 1-minute window in Redis for this project: one Lua script drops entries older
     than the window, counts the rest, and records the request only if under 100
     (`common/redis/sliding-window.ts`, since 2026-12-11; was a fixed-window INCR). Atomic, so two
     requests can never both take the last slot
   - Key: ratelimit:global:{projectId} (sorted set, one member per admitted request)
   - Over limit → 429 Too Many Requests
   - Applied to every project-scoped route (Notifications, Templates, Preferences, Widget) — the
     one exception is `POST /v1/projects`, which has no project yet at request time and uses a
     separate per-IP limiter instead (`IpRateLimitGuard`, 10 req / 15 min)

4. NotificationsController
   - ValidationPipe validates body against SendNotificationDto (whitelist: true)
   - Calls notification.service.create()

5. notification.service.create()
   - Checks idempotency: GET Redis key nfy:dedup:{projectId}:{idempotencyKey} (fast path only)
   - If exists → return existing notificationId (no duplicate)
   - Creates Notification record in DB (status: QUEUED). The unique index on
     (projectId, idempotencyKey) is the real dedup guard: if it refuses the insert (a concurrent
     identical send won, or the 24h cache entry expired), the existing row is returned as a
     duplicate and nothing is enqueued
   - Sets dedup key in Redis with 24h TTL
   - Adds job to notification.queue: { notificationId, projectId, userId, type, data, templateId }
   - Returns { notificationId }

6. Route handler returns 202 Accepted: { notificationId, status: "queued" }

7. [Async] notification.worker picks up job
   - Loads notification from DB
   - Calls routing.service.resolve(projectId, userId, type)
     - Checks UserPreference for this user + type
     - Falls back to project defaults
     - Returns: ['email', 'inapp']
   - For each resolved channel: (⚠️ the per-user-per-channel rate limit below is not implemented — only the design intent)
     - Checks per-user-per-channel rate limit
     - Calls delivery.service.updateStatus(notificationId, channel, SENDING)
     - Calls provider.send(payload)
     - On success: delivery.service.updateStatus(..., DELIVERED)
     - On failure: delivery.service.updateStatus(..., FAILED, error)
       - BullMQ handles retry with exponential backoff

8. [In-app channel path]
   - inapp.provider.send() publishes to Redis channel: notify:{projectId}:{userId}
   - ws.server is subscribed to all notify:* channels
   - ws.server emits to Socket.io room: room:{projectId}:{userId}
     (⚠️ 2026-11-17: both were keyed by userId alone until this date, which leaked live
     notifications across projects sharing a userId — security-audit.md #16)
   - Widget receives 'notification' event, updates bell in real time
```

---

## 3. WebSocket Authentication Flow

```
Widget init: initNotifyre({ projectId, userId, token })

1. Widget calls: POST /v1/widget/token
   (Developer's backend calls this with their API key to generate a short-lived token for the end user)
   Returns: { token: "eyJ...", expiresAt } (signed JWT, contains userId + projectId, TTL from
   JWT_EXPIRES_IN — decoded from the freshly-signed token itself, not recomputed separately)

2. Widget connects: io.connect(WS_URL, { auth: { token: widgetToken } })

3. ws.server auth middleware:
   - Verifies JWT signature
   - Extracts userId + projectId
   - Attaches to socket

4. Socket joins room: socket.join(`room:${projectId}:${userId}`)  (⚠️ project-scoped since 2026-11-17)

5. On notification event from Redis Pub/Sub:
   - ws.server emits to room: socket.to(`room:${projectId}:${userId}`).emit('notification', payload)

6. Widget receives event, updates UI immediately
```

---

## 4. Routing Decision Logic

```
routing.service.resolve(projectId, userId, notificationType):

1. Load UserPreference from Redis cache
   Key: prefs:{projectId}:{userId}:{notificationType}
   TTL: 5 minutes

2. Cache miss: query DB
   SELECT * FROM user_preferences
   WHERE project_id = ? AND user_id = ? AND notification_type = ?

3. No preference found: use project default channel config

4. Apply preference rules:
   - channel.enabled = false → skip channel
   - channel.schedule: { from, to, timezone } → check if current time in window
   - channel.frequency: "INSTANT" | "DIGEST" → INSTANT = send now, DIGEST = defer to a batch
   - ⚠️ `frequency` was implemented Phase 3 (2026-08-17) — see `RoutingService.resolve()`, which now
     returns `{immediate, digest}` instead of a flat channel list. `schedule`/`{from,to,timezone}`
     (time-of-day windows) still doesn't exist — that's a separate, still-unbuilt idea from this one.

5. Return two lists — channels to send immediately, and channels deferred to a digest batch
   (RoutingService.resolve()'s actual return shape: `{ immediate: ChannelType[], digest: ChannelType[] }`)
```

---

## 5. Data Flow — Delivery State Machine

```
Every notification per channel goes through these states (logged in delivery_logs):

QUEUED → SENDING → DELIVERED
                 ↘ FAILED → [retry by BullMQ] → SENDING → DELIVERED
                                                          ↘ FAILED (exhausted)
                                                               ↘ DEAD_LETTER

State transitions always written to delivery_logs table.
Current state always reflected on notifications.status (denormalized for fast queries).

⚠️ `DEAD_LETTER` does not exist in the actual `NotificationStatus`/`DeliveryStatus` enums today
(`packages/types/src/notification.types.ts`) — an exhausted job's failed attempts just stay as
`FAILED` rows, retained via BullMQ's `removeOnFail` (up to 5000), with no separate dead-letter state
or queue.
```

---

## 6. Redis Key Schema

```
# API Key cache (auth fast path)
auth:apikey:{hashedKey}                     → JSON(Project)           TTL: 5 min

# Idempotency / deduplication
nfy:dedup:{projectId}:{idempotencyKey}      → notificationId           TTL: 24h

# Rate limiting (sliding-window log since 2026-12-11: a sorted set scored by request time in ms,
# trimmed and counted in one Lua script, common/redis/sliding-window.ts; was a fixed-window INCR)
ratelimit:global:{projectId}                → zset of admitted requests TTL: 1 min after last admit
ratelimit:ip:{ip}                           → zset                     TTL: 15 min after last admit
                                             (POST /v1/auth/signup only — ⚠️ moved here 2026-08-18
                                              from the old public POST /v1/projects, which it no
                                              longer guards since project creation now requires a
                                              logged-in session; not in the original design)
ratelimit:email:{email}                     → zset                     TTL: 15 min (signup + login, per address)
ratelimit:ip:{route}:{ip}                   → zset                     TTL: the route's window
                                             (RouteIpRateLimitGuard: status 60/min, google 30/15 min —
                                              each route its own key, never ratelimit:ip:{ip})
ratelimit:user:{projectId}:{userId}:{channel}:{windowTs} → count       TTL: 1h window
                                             ⚠️ not implemented — design intent only

# User preference cache
prefs:{projectId}:{userId}:{type}           → JSON(UserPreference[])   TTL: 5 min

# Dashboard sessions (⚠️ added 2026-08-18, not in the original design)
session:{token}                             → userId                   TTL: 7 days, sliding
session:{token}:project                     → projectId                TTL: 7 days, sliding
                                             (⚠️ added 2026-08-21 for the multi-project switcher —
                                              the session's currently *active* project; falls back
                                              to the account's first-owned project if unset/stale;
                                              deleted alongside session:{token} on logout)
authfail:{ip}                               → zset of attempts         TTL: 15 min, refreshed per attempt
                                             (/v1/auth/login attempts since the last success: the
                                              guard records the attempt before the password check, a
                                              success deletes it. Changed 2026-11-22 from "service
                                              increments on failure", which let a parallel burst past
                                              the limit. Sliding since 2026-12-11; refused attempts
                                              are recorded too, so sustained guessing stays locked out)
oauth:google:state:{state}                  → '1'                      TTL: 10 min
                                             (⚠️ added 2026-08-30 — one-time-use CSRF guard for the
                                              Google login redirect flow, written by GET
                                              /v1/auth/google, verified-then-deleted by the
                                              callback; deliberately not sharing IpRateLimitGuard's
                                              ratelimit:ip:{ip} key — see
                                              security-audit.md finding #15 for why that would have
                                              been wrong)

# In-app pub/sub channel
notify:{projectId}:{userId}                 → (pub/sub channel, no storage; project-scoped since 2026-11-17)
```

---

## 7. Queue Architecture

```
Queues (BullMQ + Redis):

notification.queue
  - Default concurrency: 10 workers (⚠️ not explicitly configured yet — currently BullMQ's default)
  - Job: { notificationId, projectId, userId, type, data, templateId, channels? }
  - Retry: 3 attempts, exponential backoff (⚠️ actual config is `{ type: 'exponential', delay: 5000 }`,
    i.e. ~5s/10s/20s — not the 5s/30s/5min figures below)
  - removeOnComplete: { count: 1000 }
  - removeOnFail: { count: 5000 } (keep for debugging)
  - Priority: TRANSACTIONAL > MARKETING (⚠️ not implemented — no priority field is set on enqueue)

digest.queue (Phase 3 — ⚠️ built 2026-08-17, two stages rather than the single cron sketched here)
  - Stage 1: DigestSchedulerService — ⚠️ event-driven since 2026-11-15. When NotificationWorker
    writes a PendingDigestItem it schedules one delayed PROCESS_DIGEST job for that (project, user,
    notificationType, channel) group, firing at the end of the current window
    (DIGEST_INTERVAL_SECONDS, default 300s = 5 min). The job ID is the group hash + window index,
    so every item in a window shares one job. A sweep at boot schedules any group with
    unprocessed rows (leftovers, permanently failed jobs). Was a @nestjs/schedule interval that
    queried Postgres every 300s even when idle — that kept Neon from ever scaling to zero and
    exhausted its free compute quota (decision-log.md, 2026-11-15).
  - Stage 2: DigestWorker (a real BullMQ processor on this queue) builds one summary notification
    per group and enqueues it to notification.queue via channelsOverride (so it can't be re-deferred
    into another digest) — this is the "enqueues to notification.queue" part of the original plan.
  - ⚠️ Grouping is per channel too, not just per user per type as originally written here — a
    digest summary has to go out over one specific channel (email needs subject/html, in-app needs
    title/body), so a user opted into digest for both email and in-app gets two separate summaries.
  - ⚠️ "as TRANSACTIONAL" was never implemented — priority isn't set on enqueue anywhere in this
    codebase (see the priority note two lines up); the summary is a normal-priority job like any
    other send.

analytics.queue (nice to have — async write path)
  - Offloads delivery event writes from hot path
  - Batch inserts to analytics table every 30s
  - ⚠️ Not built, and distinct from what Analytics actually is today: `GET /v1/analytics/overview`
    and `/timeseries` are live (Phase 1), reading straight from `delivery_logs` at query time —
    no separate `analytics` table, no async write-path queue. This queue would be a later
    optimization if the read-time aggregation ever becomes a bottleneck, not a prerequisite.
```

---

## 8. Deployment Architecture (MVP)

```
Local Dev:
  docker-compose up
  ├── postgres:15
  ├── redis:7
  └── (apps run locally via turbo dev)

Production — finalized 2026-08-26, executed and live since 2026-08-30 (see decision-log.md's
entries that day — the plan changed twice the same day, this is the final one; full runbook and
current status: docs/deployment.md):
  ├── apps/api          → Render, on a dedicated Render account used for nothing else (single web
  │                          service — see the NODE_ROLE note below for why there's no separate
  │                          worker service), kept awake via an external ping (UptimeRobot hitting
  │                          /v1/status every 10min, under Render's 15min idle threshold)
  ├── apps/dashboard     → Vercel (static SPA, Vite build output) — no Next.js, no server runtime
  │                          needed; the widget's dist/notifyre-widget.js ships alongside it from
  │                          the same static host (copied into apps/dashboard/public/ pre-build)
  ├── PostgreSQL         → Neon (free tier — chosen over Render's free Postgres, which expires)
  └── Redis              → Upstash (free tier, standard Redis-protocol endpoint, works with
                             BullMQ/ioredis as-is — independent of whichever platform hosts
                             apps/api, so this was never actually gated on Render vs. anything else)

⚠️ Railway was the initial pick, then reconsidered: Render's free-tier sleep (which would kill this
app's WebSocket connections) turns out to be fully preventable with the keep-alive ping above — a
service that never goes idle never tears its connections down either. The real cost of that trick,
found while working through the numbers: Render pools 750 free instance-hours per *account*, and
keeping one service alive 24/7 already uses ~720-744 of them, leaving ~6 hours of margin and zero
room for a second always-on free service in the same account — hence the dedicated account, not
reusing an existing one that already runs other services. No custom domain was bought either, which
forced a real code change regardless of platform choice: apps/dashboard and apps/api land on two
unrelated free-tier domains with no shared root domain, so the session cookie's SameSite couldn't
stay Lax in production — see auth.controller.ts's sessionCookieAttributes() and decision-log.md's
first 2026-08-26 entry.

⚠️ `NODE_ROLE` is read into config (`configuration.ts`) but nothing branches on its value yet —
`main.ts` always boots the full Nest app (HTTP + WebSocket + BullMQ workers + the digest scheduler)
regardless of what it's set to. That's exactly why the plan above is one Render service, not an
api/worker split — deploying a second "worker" service today would just boot a second identical
full copy of everything, not a leaner worker-only process. Splitting them is still to be built; set
`NODE_ROLE=all` for now (the only value that reflects what the code actually does).

⚠️ ~~Single-instance-only for now: `digest-scheduler.service.ts`'s `@Interval` runs per-process.~~
Resolved 2026-11-15: digest jobs now carry a deterministic job ID per group and window, so a
second instance scheduling the same group adds nothing — BullMQ keeps one job.
```

---

## 9. Tech Stack — Final Decisions

| Layer | Choice | Why Justified |
|---|---|---|
| Backend runtime | Node.js + TypeScript | Ecosystem, async I/O, team standard |
| HTTP framework | NestJS | Guards/pipes/interceptors map to our architecture, team already knows it, rich ecosystem |
| Database | PostgreSQL 15 | Relational data with complex queries, battle-tested |
| ORM | Prisma | Best DX, type-safe queries, migrations, single schema source |
| Queue | BullMQ + Redis | This IS the product's core — retry, backoff, priority, concurrency, cron |
| WebSockets | Socket.io | Rooms per userId, reconnection, Redis adapter for multi-instance |
| Redis | ioredis | Queue backend, pub/sub, cache, rate limiter — one Redis, many uses |
| Email | Resend | Best DX, React Email support, $0 for 3000/month, simple API |
| Dashboard | Vite + React 19 + React Router 7 | Client-rendered SPA, TanStack Query for data fetching, `axios` calling `apps/api` directly (no BFF layer) — superseded the original Next.js decision, see `hld.md` |
| Styling | Tailwind CSS v4 | Utility-first, fast iteration |
| Charts | Recharts | Composable, TS support, sufficient for analytics dashboards |
| Widget | Vanilla TypeScript | Zero deps, <15KB target, no framework conflicts on host page — ⚠️ not started, `apps/widget` has no source yet |
| Monorepo | Turborepo + npm workspaces | Fast builds, workspace management, simple enough for this scale (superseded the original pnpm decision — repo actually runs on npm, `package-lock.json` is committed) |
| Auth (dashboard) | Hand-rolled Redis-backed sessions | ⚠️ Superseded Better Auth (2026-08-18, pre-deployment) — every other auth mechanism in this codebase (`ApiKeyGuard`, `RateLimitGuard`) is a small hand-rolled guard backed by the same Redis already in the stack; adding a new, unfamiliar auth framework this late was more risk than value. Email+password, bcrypt, opaque session token in a signed httpOnly cookie, 7-day sliding TTL — see `decision-log.md`'s 2026-08-18 entry. ⚠️ `Secure`/`SameSite` are environment-conditional since 2026-08-26 (`Secure: false`/`SameSite=Lax` in dev, `Secure: true`/`SameSite=None` in production — the dashboard and api deploy to unrelated domains with no shared root domain, so `Lax` alone wouldn't survive the cross-site request) — see that day's decision-log entry. ⚠️ 2026-08-30: Google OAuth added as a second on-ramp into the exact same session mechanism — same hand-rolled philosophy, a plain `fetch` against Google's token/userinfo endpoints rather than a library like `passport-google-oauth20`, matching the "no new auth dependency" precedent Better Auth was rejected under |
| Validation | Zod (dashboard forms) / class-validator (API) | Runtime validation with TS inference for the dashboard; `apps/api` uses NestJS's own class-validator DTOs, per `guidelines/coding.md` |
| Logger | Pino | Fastest Node.js logger, structured JSON, low overhead — ⚠️ not wired in yet; `apps/api` currently uses Nest's built-in `Logger` |
| Testing | Jest + Supertest | `apps/api/package.json` is scaffolded with Jest/ts-jest, not Vitest — the tech-stack decision here superseded the original. 60 unit tests across services/guards/providers, plus a real e2e suite hitting Postgres+Redis (`apps/api/test/app.e2e-spec.ts`), covering the create-project → send-notification flow end to end |
| Linting | ESLint + Prettier | Standard, auto-enforced |
| CI | GitHub Actions | `.github/workflows/ci.yml` — Postgres + Redis service containers, migrate deploy, lint, unit tests, e2e tests, on every push/PR to `main` |
