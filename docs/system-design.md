# System Design — Notifyre

**Version:** 1.0
**Phase:** 0 — Discovery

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
│  - Auth plugin               │   │  - Authenticates widget token    │
│  - Rate limit plugin         │   │  - Rooms per userId              │
│  - Route handlers            │   │  - Pushes notification events    │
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
│  - All models │  │  - Queue backend   │  │  Next.js           │
│  - Long-term  │  │  - Pref cache      │  │  - Control plane   │
│    storage    │  │  - Rate limiter    │  │  - Analytics       │
│               │  │  - Dedup keys      │  │  - Template editor │
│               │  │  - Pub/Sub         │  │  - Notification log│
└───────────────┘  └────────────────────┘  └────────────────────┘
```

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
   - Checks sliding window counter in Redis for this API key
   - Key: ratelimit:{projectId}:{windowStart}
   - Over limit → 429 Too Many Requests

4. NotificationsController
   - ValidationPipe validates body against SendNotificationDto (whitelist: true)
   - Calls notification.service.create()

5. notification.service.create()
   - Checks idempotency: GET Redis key nfy:dedup:{projectId}:{idempotencyKey}
   - If exists → return existing notificationId (no duplicate)
   - Creates Notification record in DB (status: QUEUED)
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
   - For each resolved channel:
     - Checks per-user-per-channel rate limit
     - Calls delivery.service.updateStatus(notificationId, channel, SENDING)
     - Calls provider.send(payload)
     - On success: delivery.service.updateStatus(..., DELIVERED)
     - On failure: delivery.service.updateStatus(..., FAILED, error)
       - BullMQ handles retry with exponential backoff

8. [In-app channel path]
   - inapp.provider.send() publishes to Redis channel: notify:{userId}
   - ws.server is subscribed to all notify:* channels
   - ws.server emits to Socket.io room: userId
   - Widget receives 'notification' event, updates bell in real time
```

---

## 3. WebSocket Authentication Flow

```
Widget init: initNotifyre({ projectId, userId, token })

1. Widget calls: GET /v1/widget/token
   (Developer's backend calls this with their API key to generate a short-lived token for the end user)
   Returns: { widgetToken: "eyJ..." } (signed JWT, 1h TTL, contains userId + projectId)

2. Widget connects: io.connect(WS_URL, { auth: { token: widgetToken } })

3. ws.server auth middleware:
   - Verifies JWT signature
   - Extracts userId + projectId
   - Attaches to socket

4. Socket joins room: socket.join(`room:${userId}`)

5. On notification event from Redis Pub/Sub:
   - ws.server emits to room: socket.to(`room:${userId}`).emit('notification', payload)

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
   - channel.frequency: "instant" | "digest" → instant = send now, digest = queue for batching

5. Return list of channels to send to immediately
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
```

---

## 6. Redis Key Schema

```
# API Key cache (auth fast path)
auth:apikey:{hashedKey}                     → JSON(Project)           TTL: 5 min

# Idempotency / deduplication
nfy:dedup:{projectId}:{idempotencyKey}      → notificationId           TTL: 24h

# Rate limiting (sliding window)
ratelimit:global:{projectId}:{windowTs}     → count                    TTL: 1 min window
ratelimit:user:{projectId}:{userId}:{channel}:{windowTs} → count       TTL: 1h window

# User preference cache
prefs:{projectId}:{userId}:{type}           → JSON(UserPreference[])   TTL: 5 min

# In-app pub/sub channel
notify:{userId}                             → (pub/sub channel, no storage)
```

---

## 7. Queue Architecture

```
Queues (BullMQ + Redis):

notification.queue
  - Default concurrency: 10 workers
  - Job: { notificationId, projectId, userId, type, data, templateId, channels? }
  - Retry: 3 attempts, exponential backoff (5s, 30s, 5min)
  - removeOnComplete: { count: 1000 }
  - removeOnFail: { count: 5000 } (keep for debugging)
  - Priority: TRANSACTIONAL > MARKETING

digest.queue (Phase 3)
  - Cron-based: runs every 5 min
  - Groups pending digest notifications per user per type
  - Generates summary and enqueues to notification.queue as TRANSACTIONAL

analytics.queue (nice to have — async write path)
  - Offloads delivery event writes from hot path
  - Batch inserts to analytics table every 30s
```

---

## 8. Deployment Architecture (MVP)

```
Local Dev:
  docker-compose up
  ├── postgres:15
  ├── redis:7
  └── (apps run locally via turbo dev)

Production (Railway / Render):
  ├── apps/api          → Web service (auto-scales)
  ├── apps/dashboard    → Static/SSR Next.js
  ├── worker process    → Same codebase, different entry (NODE_ROLE=worker)
  ├── PostgreSQL        → Managed DB add-on
  └── Redis             → Managed Redis add-on

Note: api and worker are the same codebase.
  NODE_ROLE=api    → starts NestJS HTTP + WebSocket servers
  NODE_ROLE=worker → starts BullMQ workers only
  NODE_ROLE=all    → both (local dev only)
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
| Dashboard | Next.js 14 + App Router | SSR, Server Components, Route Handlers as BFF |
| Styling | Tailwind CSS v4 | Utility-first, fast iteration |
| Charts | Recharts | Composable, TS support, sufficient for analytics dashboards |
| Widget | Vanilla TypeScript | Zero deps, <15KB target, no framework conflicts on host page |
| Monorepo | Turborepo + pnpm | Fast builds, workspace management, simple enough for this scale |
| Auth (dashboard) | Better Auth | Self-hosted, TypeScript-native, no vendor lock-in |
| Validation | Zod | Runtime validation with TS inference — one schema, two purposes |
| Logger | Pino | Fastest Node.js logger, structured JSON, low overhead |
| Testing | Vitest + Supertest | Fast, ESM-native, Supertest for HTTP integration tests |
| Linting | ESLint + Prettier | Standard, auto-enforced |
| CI | GitHub Actions | Free, sufficient, familiar |
