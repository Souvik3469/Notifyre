# Product Requirements Document — Notifyre

**Version:** 1.0
**Phase:** 0 — Discovery
**Status:** Draft

---

## 1. Problem Statement

Every SaaS product needs to send notifications — email, in-app, push, SMS. Every team rebuilds this from scratch. The result is always the same: scattered provider calls, no unified preference management, no delivery visibility, no retry logic, and a notification bell that requires its own backend.

Existing solutions either give you raw infrastructure (Twilio, SendGrid — bricks, not a house) or charge enterprise pricing for basic orchestration (Courier at $1250/month, Knock at $0.001/notification).

Novu exists as open-source but has clear gaps: inconsistent real-time delivery, limited widget customization, non-trivial self-hosting, and no AI layer.

---

## 2. Product Vision

> Notifyre is the notification layer your app was always missing: one API call, every channel, smart routing, a real-time in-app bell, and zero rebuilding it from scratch.

---

## 3. Target Users

**Primary:** Individual developers and small engineering teams (1–10 engineers) building SaaS products who need notification infrastructure and don't want to maintain it themselves.

**Secondary:** Startups that have outgrown their hand-rolled notification system and need to centralize.

**Not targeting (MVP):** Enterprise teams needing SSO, SOC2 compliance, on-premise deployment, or SLA-backed uptime guarantees.

---

## 4. User Stories

### Developer (API user — the paying customer)

| ID | Story | Priority |
|---|---|---|
| U1 | As a developer, I can make one API call to send a notification and Notifyre handles delivery to the right channel | P0 |
| U2 | As a developer, I can create an API key for my project and use it to authenticate | P0 |
| U3 | As a developer, I can drop a `<script>` tag into my frontend and get a working notification bell with zero backend work | P0 |
| U4 | As a developer, I can define notification templates with variables so I don't hardcode content in my app | P1 |
| U5 | As a developer, I can see the delivery status of every notification I've sent | P1 |
| U6 | As a developer, I can use the Node.js SDK instead of raw HTTP calls | P1 |
| U7 | As a developer, I can configure digest rules so users get batched summaries instead of notification floods | P2 |
| U8 | As a developer, I can schedule notifications to send at a future time | P2 |
| U9 | As a developer, I receive a webhook when a notification is delivered or fails | P2 |

### End User (the user receiving notifications inside a developer's product)

| ID | Story | Priority |
|---|---|---|
| E1 | As an end user, I see new notifications appear in the bell in real time without refreshing | P0 |
| E2 | As an end user, I can mark notifications as read | P0 |
| E3 | As an end user, I can manage which channels I receive notifications on (opt out of email, keep in-app) | P2 |

---

## 5. MVP Feature Scope

### In Scope (MVP — Phase 1 + 2)

- **Project & API Key management** — create projects, generate/revoke API keys (hashed, displayed once)
- **Send notification API** — `POST /v1/notifications` with idempotency key support
- **Email channel** — via Resend (template-rendered or inline content)
- **In-app channel** — real-time WebSocket delivery + embeddable bell widget
- **Notification templates** — create templates with `{{variable}}` interpolation, use by ID in API call
- **User preferences** — per-user per-type channel opt-in/out, consulted before routing
- **Delivery tracking** — every state transition logged: queued → sent → delivered → failed
- **Delivery analytics dashboard** — sent/delivered/failed counts, per-channel breakdown
- **Notification log** — searchable history with per-notification delivery timeline
- **Embeddable bell widget** — drop-in, themeable via CSS variables, real-time via WebSocket
- **Node.js SDK** — wraps the REST API
- **Rate limiting** — per API key and per-user-per-channel
- **Deduplication** — idempotency key prevents duplicate sends

### Explicitly Out of Scope (MVP)

⚠️ Phase 3 (2026-08-17) shipped scoped down from this list — see `docs/decision-log.md`'s 2026-08-17
entries. What actually landed vs. what's still not built:
- Push notifications (web push / FCM) — Phase 3 planned, **not built** — no `push.provider.ts` exists
- SMS channel (Twilio) — Phase 3 planned, **not built** — no `sms.provider.ts` exists
- Digest / batching — **built** (`DigestModule`, `digest-scheduler.service.ts`, `digest.worker.ts`)
- Scheduled / delayed sends — **built** (`scheduledAt` on `POST /v1/notifications`, BullMQ `delay`)
- Outbound webhooks to customer endpoints — Phase 3 planned, **not built**, not yet scheduled
- Public status page — **built** (`GET /v1/status`, public `/status` dashboard route)
- Team members / roles beyond owner — Phase 3 planned, **not built** (`TeamMember` model exists in
  the schema, unused by any route)
- AI send-time optimization — Phase 4
- Mobile SDK (iOS/Android) — future
- Self-hostable version — future
- SOC2 / enterprise compliance — future

---

## 6. Success Metrics (MVP)

| Metric | Target |
|---|---|
| API p99 latency (notification enqueue) | < 100ms |
| Notification queue to delivery time (email) | < 5 seconds median |
| In-app notification delivery latency | < 500ms (WebSocket) |
| Widget bundle size | < 15KB gzipped |
| API key auth overhead | < 5ms (Redis cache hit) |

---

## 7. Non-Functional Requirements

- **Availability:** Single-region for MVP. No HA requirement until post-launch.
- **Security:** API keys hashed (SHA-256) before storage. Never logged. HTTPS only.
- **Scalability:** Queue-based architecture means the API layer and worker layer scale independently.
- **Data retention:** Notification logs retained for 90 days (configurable per plan, future).
- **Compliance:** No PII stored beyond userId (developer-supplied opaque string). No message content indexed.

---

## 8. Open Questions (Resolved Before Phase 1)

| # | Question | Decision |
|---|---|---|
| 1 | Email provider: Resend vs SendGrid? | **Resend** — better DX, simple API, generous free tier |
| 2 | Auth for dashboard: Better Auth vs Lucia vs NextAuth? | **Better Auth** — modern, self-hosted, TypeScript-native ⚠️ superseded pre-deployment (2026-08-18): shipped as hand-rolled auth instead — bcrypt (cost 12) passwords, opaque `randomBytes(32)` session tokens in Redis behind a signed httpOnly cookie, no library dependency at all. See `docs/decision-log.md`'s 2026-08-18 entry for why. |
| 3 | Monorepo tooling: Turborepo vs Nx? | **Turborepo** — simpler config, sufficient for this scale |
| 4 | ORM: Prisma vs Drizzle? | **Prisma** — better DX, mature migrations, team familiarity |
| 5 | Widget: framework or vanilla TS? | **Vanilla TS** — zero dep conflicts, small bundle, embeds cleanly |
| 6 | Rate limiting: custom Redis or a library? | **Custom Redis guard** — need per-user-per-channel granularity workers can also check |
