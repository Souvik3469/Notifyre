# Testing

How Notifyre is tested — the automated suites in every package, and a guided manual walkthrough
(Postman + Prisma Studio + the API logs) that shows each feature's effect on the database. Run the
stack first: see [`development.md`](development.md). To test the product the way a user
would, feature by feature, use [`user-journeys.md`](user-journeys.md) instead.

## Automated
From `apps/api`:
- `npm test` — 272 unit tests across 35 suites (services, guards, providers, the validation-error
  formatter, the security-headers and secret-strength checks added 2026-11-01, `/health`, one
  controller (`auth.controller.ts`, the only one with real branching logic) — mocked DB/Redis)
- `npm run test:e2e` — 28 e2e tests against **real** Postgres + Redis (signup → create-project →
  send-notification flow, signup/login/session/logout, multi-project switching, Google OAuth
  redirect failure paths, auth rejection, validation, templates, and **concurrency**: parallel
  identical sends, a key replayed after its cache entry is gone, parallel identical template
  creates, a 120-request burst against the 100/min limit, and a parallel login burst against the
  lockout). The concurrency block listens on a real port first; supertest's per-request servers
  reset connections under a 120-request burst

Both also run in CI on every push/PR to `main`.

From `packages/sdk`: `npm test` — 24 unit tests (mocked `fetch`/`HttpClient`) covering every
resource method, URL building, retry/backoff, and error normalization. ⚠️ Down from 28 (2026-08-18)
— `createProject()`, `apiKeys.*`, and `projects.rename()` were removed along with the auth rewrite,
see `decision-log.md`'s 2026-08-18 entry.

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

It was also verified with a real browser (Phase 2, pre-auth-rewrite — "connect" and "paste an existing
key" became real email+password login on 2026-08-18, see `decision-log.md`): `npm run dev` (port 3000) alongside a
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
`decision-log.md`'s 2026-08-18 and 2026-08-21 entries for those passes' exact steps.

## Manually via Postman
A ready-to-import collection lives at
[`docs/notifyre.postman_collection.json`](notifyre.postman_collection.json) — 30 requests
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

## The guided walkthrough — Postman + Prisma Studio + logs, side by side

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
hop (`notify:{projectId}:{userId}` → Redis pub/sub → `NotificationsGateway` → Socket.io room
`room:{projectId}:{userId}`) never touches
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
