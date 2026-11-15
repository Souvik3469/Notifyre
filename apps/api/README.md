# @notifyre/api

The notification engine: a NestJS app that accepts `POST /v1/notifications`, deduplicates it,
queues it on BullMQ, and delivers it through the email (Resend) and in-app (Redis pub/sub →
Socket.io) providers according to each end user's preferences. It also serves the dashboard's
session-authenticated routes and the widget's WebSocket gateway.

Live at [`notifyre-api.onrender.com`](https://notifyre-api.onrender.com/health) — `/health` reports
the running version and commit.

## Run it

Postgres and Redis come from the repo root's `docker compose up -d`; full setup, including env
vars, migrations and seeding an API key, is in the [development guide](../../docs/development.md#setup).

```bash
npm run start:dev     # http://localhost:3001, Swagger at /docs
npm test              # 192 unit tests, mocked Postgres/Redis
npm run test:e2e      # 19 e2e tests against real Postgres + Redis
npm run lint
```

Use Node 24: the `test` script relies on Jest's `require(esm)` support for an ESM-only dependency
of `sanitize-html`, and Render runs 24 too.

## Where to look

- Endpoint reference: [`docs/api-contract.md`](../../docs/api-contract.md)
- How a send flows through the system: [`docs/system-design.md`](../../docs/system-design.md)
- Why things are the way they are: [`docs/decision-log.md`](../../docs/decision-log.md)
- Security posture and open findings: [`docs/security-audit.md`](../../docs/security-audit.md)
- Production runbook: [`docs/deployment.md`](../../docs/deployment.md)
