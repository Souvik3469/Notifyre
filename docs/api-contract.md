# API Contract — Notifyre

**Version:** v1
**Base URL:** `https://notifyre-api.onrender.com/v1` (locally: `http://localhost:3001/v1`)
> ⚠️ 2026-11-02: was `https://api.notifyre.dev/v1`, a Phase 0 placeholder that was never registered
> (NXDOMAIN) — the deployment has no custom domain (see `deployment.md`).
**Auth:** two mechanisms — `Authorization: Bearer <api_key>` and an httpOnly session cookie (see
Authentication below) — never both trusted on a single request. Projects/API-key management
(dashboard-only) accepts session auth exclusively; Notifications/Templates/Preferences/Analytics
accept *either* (API key for the SDK/webhooks, session for the dashboard's own screens), resolved by
`ApiKeyOrSessionGuard` to the same `project` either way — see `security/guidelines.md`.

> **Implementation status:** every endpoint documented below is built and tested. Real dashboard
> session auth (added pre-deployment, 2026-08-18 — see `decision-log.md`) closed the one gap that
> used to be documented here: Projects/API-key management now requires a logged-in session, not a
> self-service API key — see the Projects section below.

---

## Conventions

- All responses are JSON — except `GET /v1/auth/google` and `GET /v1/auth/google/callback`
  (⚠️ 2026-08-30), which are pure redirects by design; see the Authentication section below
- Timestamps: ISO 8601 (`2024-03-28T12:00:00.000Z`)
- IDs: UUID v4
- Errors follow a consistent shape (see Error Responses section)
- `userId` is always the developer's opaque string — Notifyre does not manage user accounts
- All list endpoints support `limit` (default: 50, max: 100) and `cursor` for pagination
- `status` values are lowercase (`"queued"`, `"delivered"`, `"failed"`, `"partially_delivered"`)
  consistently across every endpoint that returns one (send, duplicate-send, list, get-by-id).

---

## Authentication

Added pre-deployment (2026-08-18) — real email+password accounts with server-side sessions for the
dashboard. Hand-rolled (opaque Redis-backed session tokens in a signed httpOnly cookie), not a
library like Better Auth — see `decision-log.md`'s 2026-08-18 entry for why. ⚠️ 2026-08-30: Google
OAuth login added as a second way to reach the same session mechanism — same cookie, same
`createSession()`, no separate auth model, just a second on-ramp into it. See the two `/v1/auth/google*`
endpoints below. Session cookie:
`notifyre_session`, httpOnly, signed, 7-day sliding expiration (refreshed on every authenticated
request). `Secure`/`SameSite` are environment-conditional (⚠️ 2026-08-26): `Secure: false`,
`SameSite=Lax` in dev (plain `http://localhost`, where `Secure` cookies never get sent);
`Secure: true`, `SameSite=None` in production, since `apps/dashboard` and `apps/api` deploy to
unrelated domains with no shared root domain — `SameSite=Lax` only survives across subdomains of
the *same* site, and neither app is on a custom domain. See `decision-log.md`'s 2026-08-26 entry.

### `POST /v1/auth/signup`
Create an account and start a session. **No authentication required**, rate limited by IP (10
requests / 15 min, `IpRateLimitGuard` — same guard the old public project-bootstrap used).

**Request:**
```json
{ "email": "dev@example.com", "password": "a-strong-password", "name": "Jane Developer" }
```

**Response — 201 Created**, and sets the session cookie:
```json
{ "id": "user_uuid", "email": "dev@example.com", "name": "Jane Developer", "emailVerified": false }
```
`409 CONFLICT` if the email is already in use. `emailVerified` always starts `false` — there's no
verification-email flow yet (known gap, not enforced anywhere).

### `POST /v1/auth/login`
Log in and start a session. **No authentication required**, but rate limited by IP on **failed**
attempts specifically: 10 failed attempts / 15 min → `429 RATE_LIMITED` (`AuthRateLimitGuard`),
matching `security/guidelines.md`'s "10 failed attempts per IP per 15 min" rule.

**Request:**
```json
{ "email": "dev@example.com", "password": "a-strong-password" }
```

**Response — 200 OK**, and sets the session cookie:
```json
{ "id": "user_uuid", "email": "dev@example.com", "name": "Jane Developer", "emailVerified": false }
```
`401 UNAUTHORIZED` with a deliberately generic `"Invalid email or password"` on any mismatch — never
reveals whether the email or the password was wrong.

### `GET /v1/auth/google`
⚠️ Added 2026-08-30. Redirects (302) to Google's OAuth consent screen. **No authentication
required, no rate limiting** — this endpoint doesn't create anything by itself (just a Redis
CSRF-state key with a 10-minute TTL) and Google's own consent flow is the real bottleneck against
abuse; the actual account-creation risk lives in the callback below, which requires a
Google-issued code. If `GOOGLE_CLIENT_ID`/`GOOGLE_CALLBACK_URL` aren't configured, redirects
straight to `{DASHBOARD_URL}/login?error=google_not_configured` instead of erroring.

### `GET /v1/auth/google/callback`
Google's own redirect target — never called directly by the dashboard, and its query string isn't
fully within this API's control: a real Google account's callback carries `iss`, `scope`,
`authuser`, and `prompt` alongside `code`/`state`/`error` (confirmed against a real Google account,
not guessable from the OAuth2 spec alone) — ⚠️ 2026-08-30, this route reads `code`/`state`/`error`
as three separate `@Query('code')`/`@Query('state')`/`@Query('error')` params (each typed as a plain
`string | undefined`) rather than one whole-object `@Query() query: SomeDto`. A first attempt at
this fix used a method-level `@UsePipes` override instead — that didn't actually work, since Nest
composes pipes rather than letting a route-level one replace the global `ValidationPipe`; the global
pipe's `forbidNonWhitelisted: true` still ran first and still 400'd. Per-field params typed as a
primitive skip class-validator entirely (Nest's `ValidationPipe.toValidate()` only validates
class-typed parameters), so nothing here whitelist-checks the query string at all — deliberately,
since this is the one endpoint whose shape a third party controls. Exchanges the `code` for
Google's `access_token`, fetches the profile from Google's `userinfo` endpoint, and either logs
into an existing account matching that email (**auto-linked**, regardless of whether that account
was originally created via a password — Google has already verified ownership of the email via
its own OAuth flow) or creates a new account (`emailVerified: true`, a random non-bcrypt
`passwordHash` placeholder that can never match any password attempt, so the account can only ever
authenticate via Google until a "set a real password" flow exists — not built yet).

**Every outcome is a redirect, never a JSON body** — this whole flow is a sequence of full-page
browser navigations, not XHR calls:
- Success → session cookie set, redirects to `{DASHBOARD_URL}/notifications` directly (⚠️
  2026-08-31 — previously the bare `{DASHBOARD_URL}` root, relying on `/` auto-redirecting a
  logged-in visitor into the app; broke once `/` started rendering the public landing page
  unconditionally, so the callback now targets `/notifications` explicitly instead).
- User declined consent, or `code`/`state` missing → `{DASHBOARD_URL}/login?error=google_cancelled`
- CSRF state token invalid/expired/reused, or the token/profile exchange with Google itself fails →
  `{DASHBOARD_URL}/login?error=<code>`, where `<code>` is the lowercased `AppException` code
  (`unauthorized`, `unprocessable`, etc.) — the dashboard shows one generic message for any
  unrecognized code rather than surfacing it raw.
- Google reports the email as unverified (`email_verified: false`) → rejected, same
  `?error=unprocessable` path — trusting an unverified email to auto-link/auto-create an account
  would be a real account-takeover vector.

### `POST /v1/auth/logout`
End the current session. Auth: session cookie. Deletes the Redis session record and clears the
cookie. **Response — 204 No Content.**

### `GET /v1/auth/me`
The dashboard's bootstrap call — resolves the logged-in user, their *active* project, and every
project they own, in one round trip. Auth: session cookie.

**Response — 200 OK:**
```json
{
  "user": { "id": "user_uuid", "email": "dev@example.com", "name": "Jane Developer", "emailVerified": false },
  "project": { "id": "proj_uuid", "name": "My First Project", "mode": "test" },
  "projects": [
    { "id": "proj_uuid", "name": "My First Project", "mode": "test" },
    { "id": "proj_uuid_2", "name": "Second Project", "mode": "test" }
  ]
}
```
`project` is `null` only if the user hasn't created any project yet (the dashboard shows a
"create your project" prompt in that case). Otherwise `project` is whichever one is currently
**active** for this session — added 2026-08-21, see `POST /v1/auth/switch-project` below — defaulting
to the first-created project (`projects[0]`) until the user explicitly switches. `projects` lists
every project the user owns, oldest first.

### `POST /v1/auth/switch-project`
Sets which owned project is active for the current session. Auth: session cookie.

**Request:**
```json
{ "projectId": "proj_uuid_2" }
```

**Response — 200 OK:** identical shape to `GET /v1/auth/me` (a switch behaves exactly like a fresh
bootstrap call — `project` now reflects the new active project). `403 FORBIDDEN` if `projectId`
doesn't exist or isn't owned by the caller — ownership is re-verified against the DB on every switch,
never trusted from anything client-held. The active-project selection is stored server-side, in
Redis, alongside the session token itself (`session:{token}:project`, sliding 7-day TTL matching the
session) — not a client-supplied header or query param — so every session-authenticated
project-scoped route (Notifications/Templates/Preferences/Analytics, via `ApiKeyOrSessionGuard`)
picks it up automatically with no route-signature changes.

---

## Error Response Shape

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "idempotencyKey is required",
    "details": [
      { "field": "idempotencyKey", "message": "Required" }
    ]
  }
}
```

| HTTP Status | Error Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Request body/params fail schema validation |
| 401 | `UNAUTHORIZED` | Missing or invalid API key |
| 403 | `FORBIDDEN` | API key valid but no access to this resource |
| 404 | `NOT_FOUND` | Resource doesn't exist or belongs to another project |
| ~~409~~ | ~~`DUPLICATE`~~ | **Decided against for notifications.** A duplicate `idempotencyKey` returns `202` with `duplicate: true`, not an error — replaying the same request isn't a conflict, the client gets exactly what it asked for. See `POST /v1/notifications` below. |
| 409 | `CONFLICT` | Still used elsewhere: `DELETE /v1/templates/:id` returns this if the template has been used in notifications |
| 422 | `UNPROCESSABLE` | Logically invalid (e.g. template not found, no channels enabled). ⚠️ 2026-10-27: "no channels enabled" is never actually a 422 — channel resolution against the recipient's preferences happens asynchronously in `NotificationWorker`, after the send was already accepted with 202. A recipient who opted out of every eligible channel gets a notification that ends `failed` with an empty delivery timeline instead. On `POST /v1/notifications` the only 422 in practice is `Template not found`. Found while building `packages/mcp` — see `decision-log.md`'s 2026-10-27 entry |
| 429 | `RATE_LIMITED` | Rate limit exceeded |
| 500 | `INTERNAL_ERROR` | Server error (never exposes internals) |

---

## Notifications

Auth: `Authorization: Bearer <api_key>` **or** a dashboard session cookie — whichever the caller
presents (never both on one request). The SDK/webhooks use the former; the dashboard's own
Notifications/Templates/Preferences/Analytics screens use the latter, added 2026-08-18 alongside
real dashboard login (`ApiKeyOrSessionGuard`) — see `decision-log.md`'s 2026-08-18 entry. Also
`RateLimitGuard` on every route in this section (100/min per project — see `security/guidelines.md`),
same as before the auth rewrite; it stacks with whichever of the two guards above authenticated the
request.

### `POST /v1/notifications`
Send a notification. Returns immediately (202) — delivery is async.

**Request:**
```json
{
  "userId": "usr_123abc",
  "type": "order.shipped",
  "idempotencyKey": "order_456_shipped_notif",
  "templateId": "tmpl_uuid",
  "data": {
    "orderNumber": "#456",
    "trackingUrl": "https://track.example.com/456"
  }
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `userId` | string | Yes | Developer's user ID (opaque) |
| `type` | string | Yes | Notification type, e.g. `order.shipped` |
| `idempotencyKey` | string | Yes | Unique per notification. Same key = returns existing result. ⚠️ 2026-10-27: only for **24 hours** — the dedup lookup is a Redis entry with a 24h TTL, but `notifications` also has a permanent `@@unique([projectId, idempotencyKey])` that nothing catches, so a key replayed after its cache entry expires returns an unhandled `500 INTERNAL_ERROR`, permanently (reproduced locally, see `decision-log.md`'s 2026-10-27 entry). Recommended fix, not yet made: catch Prisma `P2002` in `NotificationsService.send()` and return the existing notification as `duplicate: true`. Until then, never reuse a key |
| `templateId` | string | No | Use a saved template. Required if no inline content |
| `data` | object | Yes | Template variables or inline content fields |
| `data.emailSubject` | string | No | Inline subject (only if no templateId) |
| `data.emailHtml` | string | No | Inline HTML body (only if no templateId) |
| `data.inappTitle` | string | No | Inline in-app title (only if no templateId) |
| `data.inappBody` | string | No | Inline in-app body (only if no templateId) |
| `channels` | string[] | No | Override routing: `["email", "inapp"]`. Omit to use preference routing. ⚠️ the override bypasses the recipient's preferences *entirely* (`routing.service.ts` returns it as-is, frequency included) — which is why `packages/mcp`'s `send_notification` deliberately doesn't expose it |
| `scheduledAt` | ISO 8601 datetime | No | Deliver at this time instead of immediately (Phase 3). A time already in the past is treated as immediate — not an error. Omit to send now. |

**Response — 202 Accepted:**
```json
{
  "notificationId": "notif_uuid",
  "status": "queued",
  "channels": ["email", "inapp"],
  "scheduledAt": null
}
```
`scheduledAt` echoes back exactly what was requested (`null` if omitted or not provided) — it's not
cleared just because a past timestamp resolved to immediate delivery.

**Response — 202 Accepted (duplicate `idempotencyKey`):** intentional final contract — replaying the
same request isn't an error, the client gets back exactly what it already has. `status` is the
*original* notification's current status, whatever that is right now — `"delivered"` below is just
an example; a replay sent moments after the original could just as easily see `"queued"` or
`"failed"`:
```json
{
  "notificationId": "notif_uuid_original",
  "status": "delivered",
  "channels": ["email", "inapp"],
  "duplicate": true,
  "scheduledAt": null
}
```
This now matches the fresh-send response exactly (`notificationId`/`channels`/lowercase `status`) —
both paths were unified in `notifications.service.ts` (see `notifications.service.spec.ts` for the
regression tests covering this).

**Implementation note:** delayed delivery is implemented with BullMQ's own `delay` job option
(`scheduledAt.getTime() - Date.now()`, clamped to `>= 0`) — the job simply isn't picked up by
`NotificationWorker` until that much time has passed. No separate scheduler/cron process exists for
this; `Notification.scheduledAt` (a column that existed in the schema since Phase 0, unused until
now — see `db-schema.md`) is persisted purely for display/audit, not for driving the delay itself.

---

### `GET /v1/notifications`
List notifications for the project.

**Query params:**
| Param | Type | Default | Notes |
|---|---|---|---|
| `userId` | string | — | Filter by end user |
| `type` | string | — | Filter by notification type |
| `status` | string | — | Filter: `queued`, `sending`, `delivered`, `failed`. ⚠️ 2026-10-27: these documented lower-case values match nothing — statuses are stored upper case (`DELIVERED`) and the filter is passed to Prisma unchanged, so only `?status=DELIVERED` etc. works, even though every response returns them lower case. Found live while validating `packages/mcp`, whose `list_notifications` now upper-cases the filter as a workaround. Recommended fix, not yet made: `status: query.status.toUpperCase()` in `NotificationsService.findAll()`. `partially_delivered` is also a real status (`delivery.service.ts`), missing from this list |
| `limit` | number | 50 | Max 100 |
| `cursor` | string | — | Pagination cursor from previous response |
| `from` | ISO date | — | Created after. ⚠️ 2026-10-27: not implemented — `notifications.controller.ts`'s `findAll` never reads `from`/`to`, and the SDK's `ListNotificationsQuery` doesn't expose them |
| `to` | ISO date | — | Created before. ⚠️ not implemented, see `from` |

**Response — 200 OK:**
```json
{
  "data": [
    {
      "id": "notif_uuid",
      "userId": "usr_123",
      "type": "order.shipped",
      "status": "delivered",
      "channels": ["email", "inapp"],
      "createdAt": "2024-03-28T12:00:00.000Z",
      "scheduledAt": null
    }
  ],
  "pagination": {
    "cursor": "eyJpZCI6InV1aWQifQ==",
    "hasMore": true
  }
}
```

---

### `GET /v1/notifications/:notificationId`
Get a single notification with full delivery timeline. `404 NOT_FOUND` if it doesn't exist or
belongs to another project — ⚠️ was a `422 UNPROCESSABLE` until 2026-08-23, inconsistent with every
other by-id lookup in this API (e.g. `GET /v1/templates/:templateId`); fixed to match.

**Response — 200 OK:**
```json
{
  "id": "notif_uuid",
  "userId": "usr_123",
  "type": "order.shipped",
  "templateId": "tmpl_uuid",
  "status": "delivered",
  "channels": ["email", "inapp"],
  "data": { "orderNumber": "#456" },
  "createdAt": "2024-03-28T12:00:00.000Z",
  "scheduledAt": null,
  "deliveryTimeline": [
    {
      "channel": "email",
      "status": "delivered",
      "provider": "resend",
      "providerMsgId": "re_abc123",
      "durationMs": 342,
      "attempt": 1,
      "timestamp": "2024-03-28T12:00:01.234Z"
    },
    {
      "channel": "inapp",
      "status": "delivered",
      "provider": "socket",
      "durationMs": 12,
      "attempt": 1,
      "timestamp": "2024-03-28T12:00:01.100Z"
    }
  ]
}
```

---

## Templates

Auth: same as Notifications (API key or session). Rendered email HTML is
sanitized against an allowlist at send time (`email.provider.ts`), per `security/guidelines.md` —
both HTML injected via `{{variable}}` substitution and HTML written directly into the template are
covered (see `email.provider.spec.ts` for the exact cases tested).

### `POST /v1/templates`
Create a notification template.

**Request:**
```json
{
  "name": "order-shipped",
  "type": "order.shipped",
  "email": {
    "subject": "Your order {{orderNumber}} has shipped!",
    "html": "<p>Hi {{firstName}}, your order is on its way.</p>",
    "text": "Hi {{firstName}}, your order {{orderNumber}} is on its way."
  },
  "inapp": {
    "title": "Order {{orderNumber}} shipped",
    "body": "Your order is on its way. Track it here.",
    "actionUrl": "{{trackingUrl}}"
  }
}
```

**Response — 201 Created:**
```json
{
  "id": "tmpl_uuid",
  "name": "order-shipped",
  "type": "order.shipped",
  "createdAt": "2024-03-28T12:00:00.000Z"
}
```

---

### `GET /v1/templates`
List templates. Returns array of template summaries (no content fields).

### `GET /v1/templates/:templateId`
Get full template with all content fields.

### `PUT /v1/templates/:templateId`
Update a template. Partial updates supported (only send fields to change).

### `DELETE /v1/templates/:templateId`
Delete a template. Returns `409 CONFLICT` if the template has been used in notifications.

---

## User Preferences

Auth: same as Notifications (API key or session). `PUT` invalidates `RoutingService`'s 5-minute
preference cache for every `notificationType` touched, so a write takes effect on the very next
send — except a `"*"` (wildcard) write, which only clears the `"*"` cache entry itself; any specific
`notificationType` already cached with the old wildcard value baked in can stay stale for up to 5
minutes (a deliberate, bounded-staleness trade-off — see the comment in `preferences.service.ts`).

### `GET /v1/preferences/:userId`
Get all preferences for a user across notification types.

**Response — 200 OK:**
```json
{
  "userId": "usr_123",
  "preferences": [
    {
      "notificationType": "*",
      "channel": "sms",
      "enabled": false,
      "frequency": "INSTANT"
    },
    {
      "notificationType": "marketing.weekly",
      "channel": "email",
      "enabled": false,
      "frequency": "DIGEST"
    }
  ]
}
```
`frequency` (Phase 3): `"INSTANT"` (default) sends as soon as the notification is processed;
`"DIGEST"` batches that channel's matching notifications into a periodic summary instead — see
"Digest / Batching" below.

---

### `PUT /v1/preferences/:userId`
Set channel preferences for a user. Upserts (creates or updates).

**Request:**
```json
{
  "preferences": [
    {
      "notificationType": "*",
      "channel": "sms",
      "enabled": false
    },
    {
      "notificationType": "order.shipped",
      "channel": "email",
      "enabled": true,
      "frequency": "DIGEST"
    }
  ]
}
```
`frequency` is optional per entry — omit it to leave (or default to) `"INSTANT"`.

**Response — 200 OK:**
```json
{
  "userId": "usr_123",
  "updated": 2
}
```

---

## Digest / Batching

Not a REST endpoint — a background behavior triggered entirely by `frequency: "DIGEST"` preference
rules (above). Implemented Phase 3 (2026-08-17):

1. A notification's channel resolves to `DIGEST` at send time (`RoutingService`) → instead of
   delivering immediately, a `PendingDigestItem` row is written and the original notification's
   status stays `queued` (not a failure — just not delivered yet).
2. Writing that row also schedules one delayed `PROCESS_DIGEST` job for its group
   (project + user + notification type + **channel**), firing at the end of the current digest
   window (`DIGEST_INTERVAL_SECONDS`, default 300 = 5 minutes). Further items for the same group
   in the same window share that one job. ⚠️ Until 2026-11-15 this was a periodic scheduler that
   queried Postgres every interval whether or not anything was pending — see `decision-log.md`.
3. `DigestWorker` builds one summary notification per group (count + a generic aggregate
   message — there's no per-type "digest template"), and sends it through the normal
   notification pipeline with the channel forced via `channelsOverride` (so the summary itself can
   never be re-deferred into another digest).

The original, individual notifications stay in their own `queued` state permanently — only the
summary notification (a new, separate row) ever reaches `delivered`. There is no API to read digest
grouping or force an early flush; it's purely driven by the scheduler interval.

---

## Analytics

Auth: same as Notifications (API key or session).

`sent`/`delivered`/`failed` are computed from terminal-state `delivery_logs` rows only (`DELIVERED`,
`FAILED`, `BOUNCED`) — the transient `SENDING` row that precedes each isn't counted as a separate
event. `BOUNCED` is folded into `failed` for these aggregates rather than broken out separately.

### `GET /v1/analytics/overview`
Aggregate delivery stats for the project.

**Query params:** `from`, `to` (ISO dates), `channel` (filter)

**Response — 200 OK:**
```json
{
  "period": {
    "from": "2024-03-01T00:00:00.000Z",
    "to": "2024-03-28T23:59:59.000Z"
  },
  "totals": {
    "sent": 12450,
    "delivered": 12180,
    "failed": 270,
    "deliveryRate": 0.978
  },
  "byChannel": {
    "email": { "sent": 8200, "delivered": 7980, "failed": 220 },
    "inapp": { "sent": 4250, "delivered": 4200, "failed": 50 }
  }
}
```

---

### `GET /v1/analytics/timeseries`
Hourly/daily delivery counts for charting.

**Query params:** `from`, `to`, `granularity` (`hour` | `day`), `channel`

**Response — 200 OK:**
```json
{
  "granularity": "day",
  "series": [
    {
      "timestamp": "2024-03-27T00:00:00.000Z",
      "sent": 450,
      "delivered": 441,
      "failed": 9
    }
  ]
}
```

---

## Projects & API Keys

Every route here except `GET /v1/projects/me` requires a logged-in session (see Authentication
above) — this is dashboard-only account/key management, not part of the programmatic notification
API. `GET /v1/projects/me` is the one deliberate holdout: it stays API-key-authed for the SDK, so a
backend integration can look up which project its own key belongs to without a human ever logging
in. No route mixes the two auth types.

### `POST /v1/projects`
Create a project owned by the logged-in user. Auth: session cookie.

**Request:**
```json
{ "name": "My First Project" }
```

**Response — 201 Created:**
```json
{
  "project": { "id": "proj_uuid", "name": "My First Project", "mode": "test" },
  "apiKey": {
    "id": "key_uuid",
    "name": "Default Key",
    "key": "nfy_test_xxxxxxxxxxxxxxxxxxxx",
    "prefix": "nfy_test_xxxx",
    "createdAt": "2024-03-28T12:00:00.000Z"
  }
}
```
> `apiKey.key` is returned exactly once. It cannot be retrieved again. New projects always start in
> `test` mode (`nfy_test_` keys) — there is no endpoint yet to promote a project to `live` mode.
>
> ⚠️ Until 2026-08-18 this was a fully public, unauthenticated endpoint (bootstrap via `ownerEmail`
> in the body) — that's gone. Account creation now always precedes project/key creation, matching
> how Stripe/Resend/Twilio actually work. This was a deliberate breaking change to the SDK's public
> surface — see the Node.js SDK section of `features.md` and `decision-log.md`'s 2026-08-18 entry.

### `GET /v1/projects/me`
Get the project associated with the current **API key** (not a session — see the note above). Lets
a backend integration resolve which project its own key belongs to.

**Response — 200 OK:**
```json
{ "id": "proj_uuid", "name": "My First Project", "mode": "test" }
```

### `PATCH /v1/projects/:projectId`
Rename a project you own. Auth: session cookie — a project you don't own gets `403 FORBIDDEN`.

**Request:**
```json
{ "name": "My Renamed Project" }
```

**Response — 200 OK:**
```json
{ "id": "proj_uuid", "name": "My Renamed Project", "mode": "test" }
```

### `GET /v1/projects/:projectId/api-keys`
List API keys for a project you own (shows prefix + metadata, never the hash). Auth: session
cookie — a project you don't own gets `403 FORBIDDEN`.

### `POST /v1/projects/:projectId/api-keys`
Generate an additional API key for a project you own. Auth: session cookie.

**Request:**
```json
{ "name": "Production Server" }
```

**Response — 201 Created:**
```json
{
  "id": "key_uuid",
  "name": "Production Server",
  "key": "nfy_test_xxxxxxxxxxxxxxxxxxxx",
  "prefix": "nfy_test_xxxx",
  "createdAt": "2024-03-28T12:00:00.000Z"
}
```
> `key` is returned exactly once. It cannot be retrieved again.

### `DELETE /v1/projects/:projectId/api-keys/:keyId`
Revoke an API key immediately (sets `revokedAt`; the row isn't deleted). Auth: session cookie.

---

## Widget Auth (Called from Developer's Backend)

### `POST /v1/widget/token`
Generate a short-lived JWT for authenticating the embeddable widget.
Auth: API key (server-side call from developer's backend).

**Request:**
```json
{
  "userId": "usr_123abc"
}
```

**Response — 200 OK:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresAt": "2024-03-28T13:00:00.000Z"
}
```

> Developer embeds this token in their frontend page, widget uses it to connect.

---

## WebSocket Events (Socket.io)

**Connection:** `wss://notifyre-api.onrender.com` (locally: `ws://localhost:3001`) — ⚠️ was
`wss://api.notifyre.dev` until 2026-11-02, never a real host
**Namespace:** `/widget` — e.g. `io('http://localhost:3001/widget', { auth: { token } })`
**Auth:** `{ auth: { token: "<widgetToken>" } }`

### Server → Client Events

| Event | Payload | When |
|---|---|---|
| `notification` | `{ id, type, title, body, actionUrl, createdAt }` | New notification for this user |
| `notification.read` | `{ notificationId }` | Confirmed server received read |
| `preferences` | `{ preferences: [{ notificationType, channel, enabled, frequency }] }` | Sent in response to `get_preferences`, and again after `set_preferences` finishes — always the server's own fresh view, scoped to the connected socket's `userId`/`projectId`. `frequency` (`"INSTANT"` \| `"DIGEST"`) is included in this echo but can't be set via `set_preferences` (see below) — only via the REST `PUT /v1/preferences/:userId` |

### Client → Server Events

| Event | Payload | When |
|---|---|---|
| `mark_read` | `{ notificationId }` | User marks a notification as read. Persists `notifications.read_at` (only if the notification belongs to the connected socket's `userId`/`projectId` — otherwise a silent no-op), then echoes `notification.read` back. |
| `mark_all_read` | `{}` | User marks all as read. 🚧 Documented here, not implemented — no handler exists in `notifications.gateway.ts`. |
| `get_preferences` | `{}` | Fetches the connected user's preferences (same data as `GET /v1/preferences/:userId`, but scoped implicitly by the socket's own identity — no `userId` param needed or accepted). Responds with `preferences`. Added for the widget's embeddable preference center (Phase 2). |
| `set_preferences` | `{ preferences: [{ notificationType, channel, enabled }] }` | Upserts the given rules (same semantics as `PUT /v1/preferences/:userId`). Malformed entries (bad `channel` enum value, empty/oversized `notificationType`, wrong types) are silently dropped rather than erroring, since socket messages aren't run through NestJS's `ValidationPipe`. Responds with `preferences`, the server's fresh view after the write. |

---

## System Status

### `GET /v1/status`
Public — **no authentication required** (same category as `/health`; see `security/guidelines.md`).
Checks whether the shared database and Redis are currently reachable. Added Phase 3 (2026-08-17).

**Response — 200 OK:**
```json
{
  "status": "operational",
  "checks": {
    "database": { "status": "up", "latencyMs": 4 },
    "redis": { "status": "up", "latencyMs": 1 }
  },
  "build": {
    "version": "1.5.0",
    "commit": "4a00253",
    "startedAt": "2024-03-28T11:42:10.000Z",
    "uptimeSeconds": 1070
  },
  "timestamp": "2024-03-28T12:00:00.000Z"
}
```
`status` is `"operational"` only if both checks are `"up"`, otherwise `"degraded"`. Never
project-scoped — there's no per-project status, and nothing here reveals which projects exist or
what they've sent. `build` carries the same payload as `GET /health` (below) so a single call can
answer both "is it healthy" and "which deploy is answering".

### `GET /health`
Public — **no authentication required**. Liveness probe and deployed build identity. Added 2026-11-01.

Deliberately touches **neither the database nor Redis**: platform health checks poll this on a short
interval, and every Redis command is metered on the Upstash free tier, so a dependency check here
would burn quota continuously. Use `/v1/status` when you want the dependency state.

**Response — 200 OK:**
```json
{
  "status": "ok",
  "version": "1.5.0",
  "commit": "4a00253",
  "startedAt": "2024-03-28T11:42:10.000Z",
  "uptimeSeconds": 1070
}
```

| Field | Meaning |
|---|---|
| `version` | `apps/api/package.json` version. Moves only on a deliberate bump, so it cannot by itself tell you whether a given push is live. |
| `commit` | Short SHA from Render's injected `RENDER_GIT_COMMIT`. **This is the field that proves a deploy landed** — compare it against the SHA you pushed. Reports `unknown` outside Render. |
| `startedAt` | Process boot time (ISO 8601). |
| `uptimeSeconds` | Seconds since boot. Resets to ~0 on every redeploy, so a small value corroborates a fresh deploy. |
