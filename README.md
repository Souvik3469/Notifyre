# Notifyre

[![CI](https://github.com/Souvik3469/Notifyre/actions/workflows/ci.yml/badge.svg)](https://github.com/Souvik3469/Notifyre/actions/workflows/ci.yml)

Notification infrastructure as a service. Your backend makes one API call; Notifyre decides which
channels it goes to based on each user's preferences, deduplicates retries, queues and delivers
it, and records every step. Your users see it arrive live in an in-app bell you embed with one
`<script>` tag.

**Live:** [dashboard](https://notifyre.vercel.app) ·
[API health](https://notifyre-api.onrender.com/health) ·
[status](https://notifyre.vercel.app/status) ·
[API reference (Swagger)](https://notifyre-api.onrender.com/docs)

## What it does

- **One call, every channel.** `POST /v1/notifications` returns `202` once the job is durable;
  delivery to email (Resend) and the in-app bell happens behind it.
- **Real-time in-app bell.** A ~15 KB (gzipped) embeddable widget that receives notifications over WebSockets
  and includes its own preference panel.
- **Preference-aware routing.** Per-user, per-type, per-channel rules decide where a notification
  goes, and whether it goes now or into a periodic **digest**.
- **Dedup and rate limiting.** Idempotency keys stop a retried request from sending twice;
  Redis-backed limits per project, per IP and per email address.
- **Delivery tracking.** Every state change (queued, sending, delivered, failed) is logged per
  channel and queryable, with analytics on top.
- **A dashboard** for projects, API keys, templates, preferences, notification history and
  analytics, behind email/password or Google login.
- **An MCP server**, so AI agents such as Claude can send notifications and check delivery through
  eight tools ([`docs/mcp.md`](docs/mcp.md)).

## How a notification flows

```
POST /v1/notifications
  → auth (API key or dashboard session) → rate limit → validate
  → dedup check (Redis) → save as QUEUED → enqueue (BullMQ) → 202
                                               │
  NotificationWorker ◄─────────────────────────┘
  → resolve channels from the user's preferences (immediate or digest)
  → EmailProvider (Resend)  or  InAppProvider → Redis pub/sub → Socket.io → the user's bell
  → delivery_logs row at every state change
```

The full request path, module wiring and Redis key layout are in
[`docs/development.md`](docs/development.md#architecture--how-the-pieces-actually-connect) and
[`docs/system-design.md`](docs/system-design.md).

## Try it

**On the live deployment:** sign up at [notifyre.vercel.app](https://notifyre.vercel.app), create a
project, and copy its API key from Settings. New projects run in test mode, so email is sandboxed
and nothing reaches a real inbox. Then:

```bash
curl -X POST https://notifyre-api.onrender.com/v1/notifications \
  -H "Authorization: Bearer $NOTIFYRE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "userId": "usr_123", "type": "order.shipped", "idempotencyKey": "order-1234-shipped",
        "data": { "inappTitle": "Your order has shipped", "inappBody": "Order #1234 is on its way." } }'
```

The notification appears under Notifications in the dashboard with its delivery timeline. The API
is on Render's free tier, so the first request after a quiet spell can take a few seconds to wake
it.

**Locally:** Node 24 and Docker Desktop, then:

```bash
npm install
cp .env.example .env && ln -s ../../.env apps/api/.env && ln -s ../../.env packages/database/.env
docker compose up -d                 # Postgres on 5433, Redis on 6379
npm run db:generate && npm run db:migrate && npm run db:seed   # seed prints a test API key
(cd apps/api && npm run dev)         # API on :3001, Swagger at /docs
(cd apps/dashboard && npm run dev)   # dashboard on :3000
```

[`docs/development.md`](docs/development.md) covers each step, every environment variable, and
what to do when a port is already taken.

## Use it from code

```ts
import { Notifyre } from '@notifyre/sdk'

const notifyre = new Notifyre(process.env.NOTIFYRE_API_KEY)

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  idempotencyKey: 'order-1234-shipped',
  data: { inappTitle: 'Your order has shipped', inappBody: 'Order #1234 is on its way.' },
})

// Server side: mint a short-lived token for the signed-in user's bell
const { token } = await notifyre.widget.mintToken(user.id)
```

```html
<script src="https://notifyre.vercel.app/notifyre-widget.js"></script>
<script>NotifyreWidget.initNotifyre({ userId: currentUser.id, token })</script>
```

The [landing page](https://notifyre.vercel.app/#quickstart) walks through preferences, templates
and delivery status the same way. The SDK and widget aren't published to npm yet; they live in
`packages/sdk` and `apps/widget`.

## Stack

| Part | Built with |
|---|---|
| `apps/api` | NestJS, Prisma + PostgreSQL, BullMQ + Redis, Socket.io, Resend |
| `apps/dashboard` | Vite, React 19, React Router 7, TanStack Query, Tailwind |
| `apps/widget` | Vanilla TypeScript and socket.io-client, bundled by esbuild into one script |
| `packages/sdk` | TypeScript, `fetch`, retry with exponential backoff |
| `packages/mcp` | `@modelcontextprotocol/server`, zod |
| Hosting | Render (API) · Vercel (dashboard and widget) · Neon (Postgres) · Upstash (Redis) |

## Tests

| Package | Tests | Against |
|---|---|---|
| `apps/api` | 199 unit + 24 e2e | e2e runs on real Postgres and Redis |
| `packages/mcp` | 118 | a real MCP client over an in-memory transport |
| `apps/dashboard` | 131 | Vitest and jsdom; includes a WCAG contrast check on the design tokens |
| `apps/widget` | 48 | jsdom, mocked socket.io-client |
| `packages/sdk` | 24 | mocked `fetch` |

CI runs all of them on every push and pull request. [`docs/testing.md`](docs/testing.md) explains
what each suite covers and has a guided manual walkthrough (Postman + Prisma Studio) that shows
each feature's effect on the database.

## Worth reading

The decisions behind the code are written down, including the ones that went wrong:

- **A production outage.** A Redis quota error on a healthy connection bypassed BullMQ's retry
  backoff, spun the workers at ~768 errors/second, and got the API suspended by a *different*
  provider for exceeding its bandwidth. The fix is a circuit breaker, and idle Redis cost dropped
  from 220 to 1.7 commands/minute
  ([`decision-log.md`](docs/decision-log.md), 2026-09-11, 2026-09-20 and 2026-10-01).
- **Building the MCP server.** Seven places the design turned out to be wrong once checked against
  the code, and how an agent-facing error contract differs from an HTTP one
  ([`mcp-design.md`](docs/mcp-design.md), [`mcp.md`](docs/mcp.md)).
- **A security audit, run before going public**, with each finding marked fixed, partially fixed
  or open ([`security-audit.md`](docs/security-audit.md)).
- **Hand-rolled auth**: session cookies and Google OAuth without a library, and the bugs only a
  live deployment surfaced ([`decision-log.md`](docs/decision-log.md), 2026-08-18 and 2026-08-30).

## Scope

Built: email and in-app channels, preferences, digests, scheduled sends, templates, analytics,
multiple projects per account, the widget, the SDK and the MCP server.

Not built: push, SMS, webhooks, team roles, email verification and password reset. Known gaps are
recorded rather than hidden. For example, email can currently only be reached with an explicit
`channels` list, which bypasses preferences. The open items are in
[`decision-log.md`](docs/decision-log.md) and [`security-audit.md`](docs/security-audit.md).

## Repo layout

```
apps/
  api/          NestJS notification engine: REST API, workers, WebSocket gateway
  dashboard/    Control plane and landing page (Vite + React)
  widget/       Embeddable bell + preference center
packages/
  sdk/          Node.js SDK
  mcp/          MCP server: eight agent tools over the SDK
  database/     Prisma schema, migrations, seed
  types/        Shared enums and queue payload types
docs/           Design docs, API contract, runbooks, decision log
```

## Docs

| Doc | For |
|---|---|
| [`api-contract.md`](docs/api-contract.md) | Every endpoint, request, response and error code, plus WebSocket events |
| [`development.md`](docs/development.md) | Running locally, environment variables, architecture, CI |
| [`testing.md`](docs/testing.md) | The test suites and a manual walkthrough |
| [`deployment.md`](docs/deployment.md) | The production runbook and incident checklist |
| [`decision-log.md`](docs/decision-log.md) | Why the implementation diverged from the original design, and when |
| [`CHANGELOG.md`](CHANGELOG.md) | Release history for the API and dashboard (v1.5.0) |
| [`system-design.md`](docs/system-design.md) · [`db-schema.md`](docs/db-schema.md) · [`prd.md`](docs/prd.md) | The original design documents, annotated where reality differs |

## License

[AGPL-3.0-only](LICENSE). Notifyre is a service, and AGPL's network clause means anyone who runs it
for others shares their changes with those users. `packages/sdk` and `apps/widget` are meant to be
embedded in other people's applications, so publishing either to npm would be the point to
relicense that package under MIT or Apache-2.0.
