<div align="center">

# Notifyre

**Notification infrastructure as a service.** One API call in; email, a live in-app bell or a
digest out, routed by each user's preferences.

[![CI](https://github.com/Souvik3469/Notifyre/actions/workflows/ci.yml/badge.svg)](https://github.com/Souvik3469/Notifyre/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Version](https://img.shields.io/badge/version-1.5.0-informational)

[Live dashboard](https://notifyre.vercel.app) ·
[API reference](https://notifyre-api.onrender.com/docs) ·
[Status](https://notifyre.vercel.app/status) ·
[Quickstart](#quickstart) ·
[Docs](#documentation)

**Try it without signing up:** log in at [notifyre.vercel.app](https://notifyre.vercel.app/login)
with `demo@example.com` / `notifyre-demo`. It is a shared test-mode project with sample data;
emails it sends are suppressed and never reach an inbox. `node scripts/seed-demo.mjs` recreates or
repairs it.

<img src="docs/images/landing.png" alt="Notifyre landing page: one call in, every channel out" width="900">

</div>

---

## Why Notifyre

Every product ends up building the same notification plumbing: channel routing, user preferences,
retries, deduplication, digests, delivery logs and a bell icon. Notifyre is that plumbing as a
service. Your backend makes one call:

```bash
curl -X POST https://notifyre-api.onrender.com/v1/notifications \
  -H "Authorization: Bearer $NOTIFYRE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "userId": "usr_123", "type": "order.shipped", "idempotencyKey": "order-1234-shipped",
        "data": { "inappTitle": "Your order has shipped", "inappBody": "Order #1234 is on its way." } }'
```

It returns `202` once the job is durable. Notifyre decides where the notification goes, delivers
it, retries what fails and records every step.

## Features

| | |
|---|---|
| **One call, every channel** | Email through Resend and a real-time in-app bell, from one endpoint |
| **Preference-aware routing** | Per-user, per-type, per-channel rules, including instant vs. periodic **digest** |
| **Exactly-once sends** | Idempotency keys enforced by a database constraint, so retries and concurrent duplicates never send twice |
| **Embeddable bell** | A ~15 KB (gzipped) widget with live WebSocket delivery and its own preference panel, added with one `<script>` tag |
| **Delivery tracking** | Every state change (queued, sending, delivered, failed) logged per channel, with analytics on top |
| **Templates and scheduling** | `{{variable}}` templates for each channel; `scheduledAt` for delayed sends |
| **Dashboard** | Projects, API keys, templates, preferences, history and analytics; email/password or Google login |
| **SDK and MCP server** | A typed Node.js SDK, plus an MCP server so AI agents like Claude can send and track notifications ([`docs/mcp.md`](docs/mcp.md)) |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/notifications.png" alt="Notification history"><br><sub><b>History</b>: every notification and what happened to it</sub></td>
    <td width="50%"><img src="docs/images/notification-detail.png" alt="Delivery timeline"><br><sub><b>Delivery timeline</b>: each channel's attempts, provider and timing</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/analytics.png" alt="Analytics"><br><sub><b>Analytics</b>: volume and delivery rate by channel</sub></td>
    <td width="50%"><img src="docs/images/preferences.png" alt="User preferences"><br><sub><b>Preferences</b>: per-user rules, including digest batching</sub></td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
    C[Your backend<br/>SDK · REST · MCP] -->|POST /v1/notifications| API

    subgraph API[NestJS API]
      A1[Auth<br/>API key or session] --> A2[Rate limit<br/>sliding window] --> A3[Validate] --> A4[Dedup<br/>idempotency key]
    end

    A4 -->|save QUEUED| PG[(PostgreSQL)]
    A4 -->|enqueue| Q[[BullMQ on Redis]]
    API -.->|202 Accepted| C

    Q --> W[Notification worker]
    W -->|resolve channels| PR{User preferences}
    PR -->|instant| E[Email provider<br/>Resend]
    PR -->|instant| I[In-app provider]
    PR -->|digest| D[Delayed digest job]
    I -->|Redis pub/sub| G[Socket.io gateway] --> B[Bell widget<br/>in your app]
    W -->|delivery log per state| PG
```

- **Durable before acknowledged.** The `202` only goes back once the notification row exists and
  the job is queued.
- **No polling.** Digests are scheduled as delayed jobs when an item is deferred, so an idle
  deployment makes zero database queries.
- **Scoped real-time.** Live in-app messages are keyed by project and user, so a widget token only
  ever reaches its own project's notifications.

The full request path, module wiring and Redis key layout are in
[`docs/development.md`](docs/development.md#architecture--how-the-pieces-actually-connect) and
[`docs/system-design.md`](docs/system-design.md).

## Quickstart

### 1. Get an API key

Sign up at [notifyre.vercel.app](https://notifyre.vercel.app), create a project and copy its key
from **Settings**. New projects run in test mode: email is sandboxed and nothing reaches a real
inbox.

### 2. Send from your backend

```ts
import { Notifyre } from '@notifyre/sdk'

const notifyre = new Notifyre(process.env.NOTIFYRE_API_KEY)

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  idempotencyKey: 'order-1234-shipped',
  data: { inappTitle: 'Your order has shipped', inappBody: 'Order #1234 is on its way.' },
})
```

### 3. Show the bell in your frontend

```ts
// Server side: mint a short-lived token for the signed-in user
const { token } = await notifyre.widget.mintToken(user.id)
```

```html
<script src="https://notifyre.vercel.app/notifyre-widget.js"></script>
<script>NotifyreWidget.initNotifyre({ userId: currentUser.id, token })</script>
```

The notification shows up in the user's bell and, with its delivery timeline, in your dashboard.
The [landing page](https://notifyre.vercel.app/#quickstart) walks through preferences, templates
and delivery status the same way.

> The SDK and widget are not on npm yet; they live in `packages/sdk` and `apps/widget`. The API
> runs on Render's free tier, so the first request after a quiet spell can take a few seconds.

## Run it locally

Requires Node 24 and Docker.

```bash
npm install
cp .env.example .env && ln -s ../../.env apps/api/.env && ln -s ../../.env packages/database/.env
docker compose up -d                                         # Postgres :5433, Redis :6379
npm run db:generate && npm run db:migrate && npm run db:seed # seed prints a test API key
(cd apps/api && npm run dev)                                 # API :3001, Swagger at /docs
(cd apps/dashboard && npm run dev)                           # dashboard :3000
```

[`docs/development.md`](docs/development.md) covers each step, every environment variable and
common port conflicts.

## Tech stack

| Layer | Built with |
|---|---|
| API | NestJS, Prisma, PostgreSQL, BullMQ, Redis, Socket.io, Resend |
| Dashboard | Vite, React 19, React Router 7, TanStack Query, Tailwind |
| Widget | Vanilla TypeScript and socket.io-client, bundled into one script by esbuild |
| SDK | TypeScript, `fetch`, retries with exponential backoff |
| MCP server | `@modelcontextprotocol/server`, zod |
| Hosting | Render (API) · Vercel (dashboard, widget) · Neon (Postgres) · Upstash (Redis) |

## Quality

| Package | Tests | Runs against |
|---|---|---|
| `apps/api` | 272 unit + 28 e2e | e2e on real Postgres and Redis, including concurrency bursts |
| `packages/mcp` | 118 | a real MCP client over an in-memory transport |
| `apps/dashboard` | 131 | Vitest and jsdom, including a WCAG contrast check on design tokens |
| `apps/widget` | 48 | jsdom with a mocked socket.io-client |
| `packages/sdk` | 24 | mocked `fetch` |

CI runs every suite on each push and pull request. [`docs/testing.md`](docs/testing.md) describes
what each covers, and [`docs/user-journeys.md`](docs/user-journeys.md) is a feature-by-feature
manual test guide.

**Security:** hand-rolled session auth and Google OAuth, hashed API keys with instant revocation,
breached-password checks at signup, per-project, per-IP and per-email rate limits, payload limits
and strict input validation.

## Engineering notes

The decisions behind the code are written down, including the ones that went wrong:

- **A production outage.** A Redis quota error on a healthy connection bypassed BullMQ's retry
  backoff, spun the workers at ~768 errors/second and got the API suspended by a *different*
  provider for bandwidth. The fix was a circuit breaker; idle Redis usage fell from 220 to 1.7
  commands a minute ([decision log](docs/decision-log.md), 2026-09-11 to 2026-10-01).
- **"A check isn't a lock."** Seven check-then-act races (dedup, rate limiters, login lockout)
  passed every sequential test and failed under parallel load. They were fixed with atomic Redis
  operations and database constraints, and proven with concurrency e2e tests
  ([decision log](docs/decision-log.md), 2026-11-22).
- **Keeping a serverless database asleep.** A 5-minute poller kept Neon awake around the clock and
  used up the monthly compute quota. Event-driven digest scheduling took idle queries to zero
  ([decision log](docs/decision-log.md), 2026-11-15).
- **Building the MCP server.** Seven places the design was wrong once checked against the code, and
  how an agent-facing error contract differs from an HTTP one ([`mcp-design.md`](docs/mcp-design.md)).

## Scope

**Built:** email and in-app channels, preferences, digests, scheduled sends, templates, analytics,
multiple projects per account, the widget, the SDK and the MCP server.

**Not yet:** push, SMS, outbound webhooks, team roles, email verification and password reset.
Known gaps are recorded, not hidden. For example, email is currently reached only with an explicit
`channels` list, which bypasses preferences. Open items are in the
[decision log](docs/decision-log.md).

## Documentation

| Doc | What's in it |
|---|---|
| [`api-contract.md`](docs/api-contract.md) | Every endpoint, request, response and error code, plus WebSocket events |
| [`development.md`](docs/development.md) | Local setup, environment variables, architecture, CI |
| [`user-journeys.md`](docs/user-journeys.md) | Every feature as a user journey, with steps to test it |
| [`testing.md`](docs/testing.md) | The test suites and a database-level walkthrough |
| [`deployment.md`](docs/deployment.md) | The production runbook and incident checklist |
| [`decision-log.md`](docs/decision-log.md) | Why the implementation diverged from the design, and when |
| [`CHANGELOG.md`](CHANGELOG.md) | Release history for the API and dashboard |
| [`system-design.md`](docs/system-design.md) · [`db-schema.md`](docs/db-schema.md) · [`prd.md`](docs/prd.md) | The original design, annotated where reality differs |

<details>
<summary><b>Repository layout</b></summary>

```
apps/
  api/          NestJS notification engine: REST API, workers, WebSocket gateway
  dashboard/    Control plane and landing page (Vite + React)
  widget/       Embeddable bell and preference center
packages/
  sdk/          Node.js SDK
  mcp/          MCP server: eight agent tools over the SDK
  database/     Prisma schema, migrations, seed
  types/        Shared enums and queue payload types
docs/           Design docs, API contract, runbooks, decision log
```

</details>

## License

[AGPL-3.0-only](LICENSE). Anyone who runs Notifyre as a service for others must share their changes
with those users. `packages/sdk` and `apps/widget` are meant to be embedded in other people's
applications; publishing either to npm would be the point to relicense that package under MIT or
Apache-2.0.
