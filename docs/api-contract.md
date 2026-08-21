# API Contract — Notifyre

**Version:** v1
**Base URL:** `https://api.notifyre.dev/v1` (locally: `http://localhost:3001/v1`)
**Auth:** `Authorization: Bearer <api_key>` on all endpoints unless marked public

> **Implementation status (Phase 1, complete):** every endpoint documented below — Notifications,
> Projects/API-keys, Templates, User Preferences, Widget Auth, and Analytics — is built and tested.
> One deliberate deviation from the original plan: **Projects/API-key management uses regular
> API-key auth (self-service), not dashboard session auth** — see the Projects section below for why.

---

## Conventions

- All responses are JSON
- Timestamps: ISO 8601 (`2024-03-28T12:00:00.000Z`)
- IDs: UUID v4
- Errors follow a consistent shape (see Error Responses section)
- `userId` is always the developer's opaque string — Notifyre does not manage user accounts
- All list endpoints support `limit` (default: 50, max: 100) and `cursor` for pagination
- `status` values are lowercase (`"queued"`, `"delivered"`, `"failed"`, `"partially_delivered"`)
  consistently across every endpoint that returns one (send, duplicate-send, list, get-by-id).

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
| 422 | `UNPROCESSABLE` | Logically invalid (e.g. template not found, no channels enabled) |
| 429 | `RATE_LIMITED` | Rate limit exceeded |
| 500 | `INTERNAL_ERROR` | Server error (never exposes internals) |

---

## Notifications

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
| `idempotencyKey` | string | Yes | Unique per notification. Same key = returns existing result |
| `templateId` | string | No | Use a saved template. Required if no inline content |
| `data` | object | Yes | Template variables or inline content fields |
| `data.emailSubject` | string | No | Inline subject (only if no templateId) |
| `data.emailHtml` | string | No | Inline HTML body (only if no templateId) |
| `data.inappTitle` | string | No | Inline in-app title (only if no templateId) |
| `data.inappBody` | string | No | Inline in-app body (only if no templateId) |
| `channels` | string[] | No | Override routing: `["email", "inapp"]`. Omit to use preference routing |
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
same request isn't an error, the client gets back exactly what it already has:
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
| `status` | string | — | Filter: `queued`, `sending`, `delivered`, `failed` |
| `limit` | number | 50 | Max 100 |
| `cursor` | string | — | Pagination cursor from previous response |
| `from` | ISO date | — | Created after |
| `to` | ISO date | — | Created before |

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
Get a single notification with full delivery timeline.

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

Auth: regular `Authorization: Bearer <api_key>`, same as Notifications. Rendered email HTML is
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

Auth: regular `Authorization: Bearer <api_key>`. `PUT` invalidates `RoutingService`'s 5-minute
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
2. A periodic scheduler (`DigestSchedulerService`, interval controlled by
   `DIGEST_INTERVAL_SECONDS`, default 300 = 5 minutes) groups pending items by
   project + user + notification type + **channel**, and enqueues one `PROCESS_DIGEST` job per
   group.
3. `DigestWorker` builds one summary notification per group (count + a generic aggregate
   message — there's no per-type "digest template"), and sends it through the normal
   notification pipeline with the channel forced via `channelsOverride` (so the summary itself can
   never be re-deferred into another digest).

The original, individual notifications stay in their own `queued` state permanently — only the
summary notification (a new, separate row) ever reaches `delivered`. There is no API to read digest
grouping or force an early flush; it's purely driven by the scheduler interval.

---

## Analytics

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

> ⚠️ **Deliberate deviation from the original design.** This section originally specified
> dashboard-session auth ("Dashboard-only — requires session auth, not API key") for every route
> here. That's not what's built. Real session auth (Better Auth, login pages) is Phase 2 work that
> hasn't started, and inventing throwaway session/cookie auth now — before any dashboard exists to
> use it — would just mean redoing it later. Instead:
> - **Creating a project is public**, like signing up for Resend or Postmark: one unauthenticated
>   call returns a working API key immediately.
> - **Managing that project's keys afterward requires presenting a valid key for that same
>   project** (the existing `ApiKeyGuard`) — not a session cookie.
>
> This means anyone with a valid key for project A can list/create/revoke keys for project A, but
> never for project B — enforced by `ProjectsService`'s ownership check, not by session identity.
> When real dashboard auth is eventually built, it can call this same API underneath a login.

### `POST /v1/projects`
Create a project. **No authentication required.** Creates (or reuses, by email) an owner `User`
row, the `Project`, and a first API key — all in one call.

**Request:**
```json
{ "name": "My First Project", "ownerEmail": "dev@example.com" }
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
> Rate limited by IP (10 requests / 15 min) rather than by project, since there's no project yet at
> the time of the call — see `IpRateLimitGuard`.

### `GET /v1/projects/me`
Get the project associated with the current API key. Added during the dashboard's Settings screen
build (Phase 2) — not in the original Phase 0 design — to let the dashboard resolve a `projectId` in
the "paste an existing API key" connect flow, where none is returned up front the way it is from
`POST /v1/projects`.

**Response — 200 OK:**
```json
{ "id": "proj_uuid", "name": "My First Project", "mode": "test" }
```

### `PATCH /v1/projects/:projectId`
Rename a project. Added Phase 3 (2026-08-17). Auth: a valid key **for this same project** — a key
from a different project gets `403 FORBIDDEN`, same ownership check as the API-key routes below.

**Request:**
```json
{ "name": "My Renamed Project" }
```

**Response — 200 OK:**
```json
{ "id": "proj_uuid", "name": "My Renamed Project", "mode": "test" }
```

### `GET /v1/projects/:projectId/api-keys`
List API keys for a project (shows prefix + metadata, never the hash). Auth: a valid key **for
this same project** — a key from a different project gets `403 FORBIDDEN`.

### `POST /v1/projects/:projectId/api-keys`
Generate an additional API key for a project you already hold a key for.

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
Revoke an API key immediately (sets `revokedAt`; the row isn't deleted).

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

**Connection:** `wss://api.notifyre.dev` (locally: `ws://localhost:3001`)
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
  "timestamp": "2024-03-28T12:00:00.000Z"
}
```
`status` is `"operational"` only if both checks are `"up"`, otherwise `"degraded"`. Never
project-scoped — there's no per-project status, and nothing here reveals which projects exist or
what they've sent.
