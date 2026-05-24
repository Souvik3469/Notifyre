# API Contract — Notifyre

**Version:** v1
**Base URL:** `https://api.notifyre.dev/v1`
**Auth:** `Authorization: Bearer <api_key>` on all endpoints unless marked public

---

## Conventions

- All responses are JSON
- Timestamps: ISO 8601 (`2024-03-28T12:00:00.000Z`)
- IDs: UUID v4
- Errors follow a consistent shape (see Error Responses section)
- `userId` is always the developer's opaque string — Notifyre does not manage user accounts
- All list endpoints support `limit` (default: 50, max: 100) and `cursor` for pagination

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
| 409 | `DUPLICATE` | Idempotency key already used (returns original notification) |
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

**Response — 202 Accepted:**
```json
{
  "notificationId": "notif_uuid",
  "status": "queued",
  "channels": ["email", "inapp"]
}
```

**Response — 409 Conflict (duplicate idempotency key):**
```json
{
  "notificationId": "notif_uuid_original",
  "status": "delivered",
  "channels": ["email", "inapp"],
  "duplicate": true
}
```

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
      "createdAt": "2024-03-28T12:00:00.000Z"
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
Delete a template. Returns 409 if template has been used in notifications.

---

## User Preferences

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
      "enabled": false
    },
    {
      "notificationType": "marketing.weekly",
      "channel": "email",
      "enabled": false
    }
  ]
}
```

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
      "enabled": true
    }
  ]
}
```

**Response — 200 OK:**
```json
{
  "userId": "usr_123",
  "updated": 2
}
```

---

## Analytics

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

## API Keys (Dashboard-only — requires session auth, not API key)

### `GET /v1/projects/:projectId/api-keys`
List API keys for a project (shows prefix + metadata, never hash).

### `POST /v1/projects/:projectId/api-keys`
Generate a new API key.

**Request:**
```json
{ "name": "Production Server" }
```

**Response — 201 Created:**
```json
{
  "id": "key_uuid",
  "name": "Production Server",
  "key": "nfy_live_xxxxxxxxxxxxxxxxxxxx",
  "prefix": "nfy_live_xxxx",
  "createdAt": "2024-03-28T12:00:00.000Z"
}
```
> `key` is returned exactly once. It cannot be retrieved again.

### `DELETE /v1/projects/:projectId/api-keys/:keyId`
Revoke an API key immediately.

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

**Connection:** `wss://api.notifyre.dev`
**Auth:** `{ auth: { token: "<widgetToken>" } }`

### Server → Client Events

| Event | Payload | When |
|---|---|---|
| `notification` | `{ id, type, title, body, actionUrl, createdAt }` | New notification for this user |
| `notification.read` | `{ notificationId }` | Confirmed server received read |

### Client → Server Events

| Event | Payload | When |
|---|---|---|
| `mark_read` | `{ notificationId }` | User marks a notification as read |
| `mark_all_read` | `{}` | User marks all as read |
