# Notifyre MCP server — reference

This file is written to be read by an LLM agent (or the developer configuring one) with no prior
knowledge of Notifyre. Everything needed to use the eight tools correctly is in this file. Every
schema, enum value and message below is taken from the shipped code in `packages/mcp/src/` and
was checked against a live local stack on 2026-10-27; example outputs are real responses from that
run (API keys redacted), except where a message was reworded at the final review later the same day
(the empty-preferences text, the duplicate-send text, the network send caveat): those examples show
the current shipped text, which was not re-run live.

Contents:

1. [What this is](#1-what-this-is)
2. [The Notifyre model in one page](#2-the-notifyre-model-in-one-page)
3. [Configuration](#3-configuration)
4. [Tools](#4-tools) — `send_notification`, `get_notification`, `list_notifications`,
   `get_user_preferences`, `update_user_preferences`, `list_templates`, `get_template`,
   `get_analytics_overview`
5. [Error contract](#5-error-contract)
6. [Behaviours that are not obvious](#6-behaviours-that-are-not-obvious)
7. [Known issues in the underlying API](#7-known-issues-in-the-underlying-api)
8. [What is deliberately not exposed, and why](#8-what-is-deliberately-not-exposed-and-why)
9. [Troubleshooting](#9-troubleshooting)

---

## 1. What this is

**Notifyre** is a notification service. A developer's backend makes one API call ("notify user X
about event Y") and Notifyre decides which channels to deliver on (email, in-app), respects that
end user's notification preferences, deduplicates retries, queues and retries delivery, and records
every delivery attempt.

**MCP (Model Context Protocol)** is a JSON-RPC 2.0 protocol that lets an LLM client (Claude Desktop,
Claude Code, or any other MCP client) discover and call tools exposed by a separate process. The
client sends `initialize`, then `tools/list` to learn each tool's name, description, input JSON
Schema and output JSON Schema, then `tools/call` to run one. An MCP server contains no AI — it is an
adapter that describes what it can do and then does it. The value of a standard protocol is that a
service exposes itself once and every MCP-speaking client can use it.

**This server** (`packages/mcp`, `@notifyre/mcp`) is a stdio MCP server: the client launches it as
a child process and speaks JSON-RPC over its stdin/stdout. It wraps a deliberately narrow slice of
the Notifyre REST API, through the repo's own typed SDK (`packages/sdk`), so an agent doing work on
someone's behalf can tell a human about it, check whether that message landed, and answer questions
about a user's preferences and delivery health.

It is not a pass-through. The adapter makes four decisions the raw API does not:

- **Errors are instructions.** Every failure is turned into text that says what happened, why, and
  what to do next, with retryable vs terminal stated explicitly (see [§5](#5-error-contract)).
- **Retries are safe by default.** If the caller omits `idempotencyKey`, one is derived from the
  request's content and the current UTC date, so a blind retry of an identical send is deduplicated
  instead of notifying a human twice (see [§6.1](#61-derived-idempotency-key)).
- **An agent cannot force a send past an end user's preferences.** This part is *enforced*:
  `send_notification` has no `channels` input (a call that passes one is rejected), because the
  API's channel override skips preference routing entirely. The rest is *instructed*, not enforced:
  the tool descriptions tell the agent never to use `update_user_preferences` to re-enable a channel
  to get a message through, and never to pick a different `type` or `userId` to sidestep a
  preference rule (see [§6.2](#62-delivery-always-follows-the-recipients-preferences)).
- **Results never overclaim.** A successful send is reported as *accepted for delivery*, never as
  delivered, and nothing in the tool descriptions invites polling (the API is rate limited at 100
  requests/minute per project).

Transport is stdio only. There is no HTTP transport, no MCP Resources and no MCP Prompts.

---

## 2. The Notifyre model in one page

| Concept | Meaning |
|---|---|
| **Project** | A tenant. The API key the server is configured with belongs to exactly one project, and every tool sees only that project's data. |
| **End user / `userId`** | An opaque string the developer uses to identify the person being notified (e.g. `usr_123`). Notifyre has no user records of its own; any string is valid. |
| **`type`** | A free-form notification type such as `order.shipped` or `build.finished`. Preference rules match on it. |
| **Channel** | One of `email`, `inapp`, `push`, `sms`. **Only `email` and `inapp` have delivery providers today**; `push` and `sms` are accepted in preference rules but have no effect. |
| **Project default channels** | Each project has a list of default channels (configured by the project owner, not via this server). A send is routed to those channels, minus any the recipient has disabled. The local seed project's defaults are `["inapp"]`. |
| **Preference rule** | `(userId, notificationType, channel) → enabled, frequency`. `notificationType` may be `"*"` (all types). A type-specific rule overrides a `"*"` rule for the same channel. A channel with no applicable rule is **enabled**. `frequency` is `INSTANT` (default) or `DIGEST`. |
| **Template** | Saved content with `{{variable}}` placeholders, for email (subject, HTML, text) and/or in-app (title, body, action URL). |
| **Notification status** | `queued` → `sending` → `delivered` \| `failed` \| `partially_delivered` (some channels delivered, some failed). See §6.3 and §6.4 for the two cases where `queued` or `failed` mean something specific. |
| **Delivery timeline** | One entry per delivery step per channel (`sending`, then `delivered`/`failed`), with provider, timing and error. |
| **Digest** | A channel whose rule has `frequency: DIGEST` is not sent immediately; matching notifications are batched and sent periodically (default every 300 s) as one *new* summary notification. |

Delivery is asynchronous: the API accepts a send (HTTP 202, status `queued`), and a background
worker performs delivery shortly afterwards (in the local run, ~40 ms later).

---

## 3. Configuration

The server reads exactly two environment variables at startup. Both are required; there are no
defaults.

| Variable | Required | Format | Example |
|---|---|---|---|
| `NOTIFYRE_API_KEY` | yes | must start with `nfy_live_` or `nfy_test_` | `nfy_test_…` (from `npm run db:seed` locally) |
| `NOTIFYRE_BASE_URL` | yes | absolute URL including `/v1` | `http://localhost:3001/v1` |

The local API listens on port **3001** (3000 is the dashboard). The base URL is deliberately not
defaulted here, even though the SDK's own default is now the hosted API
(`https://notifyre-api.onrender.com/v1`, since 2026-11-02 — before that it was `api.notifyre.dev`, a
host that never existed): this server is mostly run against a local or self-hosted stack, and
silently falling back to the hosted one would make a misconfigured agent fail with a confusing
`401` from somebody else's server instead of a clear startup error naming the missing variable.

Missing or malformed configuration fails at startup (exit code 1, nothing on stdout) with every
problem listed on stderr, e.g.:

```
[notifyre-mcp] ERROR NOTIFYRE_API_KEY is required: set it to a project API key (nfy_live_... or nfy_test_...); NOTIFYRE_BASE_URL is required: set it to the API base URL, e.g. http://localhost:3001/v1
```

The key is validated only for its prefix at startup; whether it is *valid* is discovered on the
first tool call (an `UNAUTHORIZED` result, see §5). The key value is never logged or echoed in any
message.

Client setup (Claude Desktop JSON, `claude mcp add`) and a local quickstart are in
[`packages/mcp/README.md`](../packages/mcp/README.md).

---

## 4. Tools

Conventions for this section:

- **Input** tables list every field of the tool's input JSON Schema. Unlisted fields are rejected:
  every input schema (including each `preferences[]` rule in `update_user_preferences`) is strict,
  listed with `additionalProperties: false`, and a call carrying an extra field fails before any API
  request is made (see the input-validation bullet below).
- Every successful result carries both `content` (one text item, a short summary written for a
  model) and `structuredContent` (an object matching the tool's `outputSchema`). Every failed result
  has `isError: true`, one text item, and no `structuredContent`.
- Timestamps are ISO 8601 strings in UTC (e.g. `2026-10-26T21:33:05.900Z`). Notification and
  template ids are UUIDs; other ids need not be (the local seed project's id is `seed-project`).
  Treat every id as an opaque string.
- If arguments fail the tool's own input schema, the MCP SDK rejects the call before any API request
  is made. This comes back as a normal tool result with `isError: true` (not a JSON-RPC error) and
  one text item of the form
  `Input validation error: Invalid arguments for tool <name>: <field>: <reason>`, or, for a field the
  schema does not list, `Input validation error: Invalid arguments for tool <name>: Unrecognized key: "<field>"`
  (e.g. `... tool send_notification: Unrecognized key: "channels"`). Remove or fix the named field
  and call again.

A full `tools/call` exchange looks like this on the wire (subsequent examples show only `arguments`
and the result):

```json
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_user_preferences","arguments":{"userId":"nobody-07798df0"}}}
```

```json
{"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"nobody-07798df0: User has no explicit preference rules. Every channel is enabled by default for every notification type, so notifications go to the project's default channels (only email and inapp have delivery providers). This is the normal state, not a restriction."}],"structuredContent":{"userId":"nobody-07798df0","preferences":[]}}}
```

### Summary

| Tool | Maps to | Side effects | Annotations |
|---|---|---|---|
| `send_notification` | `POST /v1/notifications` | **Notifies a real person** | `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true` |
| `get_notification` | `GET /v1/notifications/:id` | none | `readOnlyHint: true`, `openWorldHint: true` |
| `list_notifications` | `GET /v1/notifications` | none | `readOnlyHint: true`, `openWorldHint: true` |
| `get_user_preferences` | `GET /v1/preferences/:userId` | none | `readOnlyHint: true`, `openWorldHint: true` |
| `update_user_preferences` | `PUT /v1/preferences/:userId` | **Changes what a real person receives** | `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: true`, `openWorldHint: true` |
| `list_templates` | `GET /v1/templates` | none | `readOnlyHint: true`, `openWorldHint: true` |
| `get_template` | `GET /v1/templates/:id` | none | `readOnlyHint: true`, `openWorldHint: true` |
| `get_analytics_overview` | `GET /v1/analytics/overview` | none | `readOnlyHint: true`, `openWorldHint: true` |

---

### 4.1 `send_notification`

**Purpose.** Send a notification to one end user. It is accepted immediately and delivered
asynchronously on the project's default channels, filtered by the recipient's preferences.

**When to use.** When the user asks you to notify / tell / alert someone. Not to check status (use
`get_notification`), and never as a retry after a successful call.

**Before calling.**
- With a template: call `get_template` first and put **every** variable it lists into `data`. A
  missing variable is not an error — it renders as empty text (§6.5).
- If the notification should go by email, `data.email` must hold the recipient's address, with or
  without a template; otherwise the email attempt fails later.

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `userId` | string | yes | 1–255 characters. The recipient's end-user id. |
| `type` | string | yes | 1–100 characters. Notification type, e.g. `order.shipped`. Preference rules match on it. |
| `data` | object (string keys, any values) | yes | With `templateId`: values for the template's `{{variables}}`. Without `templateId`: inline content using the keys `emailSubject`, `emailHtml` (email) and `inappTitle`, `inappBody` (in-app). `email`: recipient address, required for email delivery. Whole request must stay under 100 KB. `{}` is valid. |
| `templateId` | string | no | Id from `list_templates`. Omit to send inline content. |
| `scheduledAt` | string | no | Full ISO 8601 date-time **with** `Z` or a `±HH:MM` offset, e.g. `2026-11-01T09:00:00Z`. Date-only values (`2026-11-01`) and offset-less values are rejected. A time in the past means "send now". |
| `idempotencyKey` | string | no | 1–255 characters. Omit it in almost all cases — one is derived (§6.1). Pass one only for a real business identifier (e.g. an order id). **Never reuse a key for a different notification, and never reuse one after 24 hours** (§7.1). |

There is **no `channels` field**, by design (§6.2); a call that includes one is rejected with
`Unrecognized key: "channels"`.

Choose the `type` that genuinely describes the notification. Never use a different `type` or
`userId` to get around a recipient's preference rule (the tool description says the same).

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `notificationId` | string | Id of the notification (the *original* one if `duplicate` is true). |
| `status` | string | Current status of that notification. `queued` for a fresh send. Not a delivery confirmation. |
| `channels` | string[] | Channels the notification is routed to at acceptance time (the project defaults; preferences are applied afterwards by the worker). |
| `duplicate` | boolean | `true` if this matched an earlier send with the same idempotency key; nothing new was sent. |
| `scheduledAt` | string \| null | The scheduled time if one was given, else `null`. |

**Example — fresh inline in-app send**

```json
{"userId":"live-user-07798df0","type":"build.finished","data":{"inappTitle":"Build finished","inappBody":"Build 07798df0 passed."}}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Notification 8ec34743-0e80-416a-bd1e-4ae1f31706f2 was accepted for delivery with status \"queued\" (channels: inapp). Acceptance is not proof the recipient received it. Do not send it again. Only if the user asked to confirm delivery, call get_notification once, after a delay, to check delivery status; never poll."}],
  "structuredContent": {"notificationId":"8ec34743-0e80-416a-bd1e-4ae1f31706f2","status":"queued","channels":["inapp"],"duplicate":false,"scheduledAt":null}
}
```

**Example — the identical call repeated (same day)**

```json
{
  "isError": false,
  "content": [{"type":"text","text":"This request matched an earlier send with the same idempotency key, so nothing new was sent. The original notification is 8ec34743-0e80-416a-bd1e-4ae1f31706f2; the original notification's current status is \"delivered\". Do not send it again. If you meant a different notification, this key was reused: send that one with a distinct idempotency key."}],
  "structuredContent": {"notificationId":"8ec34743-0e80-416a-bd1e-4ae1f31706f2","status":"delivered","channels":["inapp"],"duplicate":true,"scheduledAt":null}
}
```

**Example — with a template and a scheduled time**

```json
{"userId":"usr_123","type":"order.shipped","templateId":"002a67b7-d9cb-488f-8db0-03b70355014f","data":{"orderNumber":"A-100","firstName":"Ada"},"scheduledAt":"2026-11-01T09:00:00Z"}
```

If the original's status is `failed`, the duplicate text does **not** say "Do not send it again".
It says instead: `Call get_notification on it for the cause. If it failed with no delivery attempts,
that is the recipient's opt-out: report it and do not resend. If it was a delivery failure and the
user wants it retried, send it again with a new explicit idempotencyKey.` followed by the same
different-notification sentence. (A retry with the same arguments and no key would derive the same
key and be deduplicated again, which is why a deliberate retry needs a new explicit key.)

A scheduled send's text adds `It is scheduled for <time>.` and `structuredContent.scheduledAt`
echoes the time.

**Example — unknown template (error)**

```json
{"userId":"live-user-07798df0","type":"order.shipped","templateId":"5bbe6125-d488-4273-adf6-45d2247e9f9a","data":{}}
```

```json
{"isError": true, "content": [{"type":"text","text":"The server could not process the request: Template not found. The templateId does not match a template in this project. Call list_templates to see valid template ids, fix templateId, and retry. This is recoverable."}]}
```

---

### 4.2 `get_notification`

**Purpose.** One notification's current status and full delivery timeline.

**When to use.** Only when the user asked whether a notification arrived. Call it **at most once
more** after a send, after a short delay (a few seconds is enough locally). Do not poll.

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `notificationId` | string | yes | Min length 1. From `send_notification` (`notificationId`) or `list_notifications` (`id`). |

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Notification id. |
| `userId` | string | Recipient. |
| `type` | string | Notification type. |
| `templateId` | string \| null | Template used, or `null`. |
| `status` | string | One of `queued`, `sending`, `delivered`, `failed`, `partially_delivered`. |
| `channels` | string[] | Channels resolved for this notification. |
| `data` | object | The `data` it was sent with. |
| `createdAt` | string | Creation time. |
| `scheduledAt` | string \| null | Scheduled time, or `null`. |
| `deliveryTimeline` | array | Chronological delivery steps (below). Empty if nothing was attempted. |

Each `deliveryTimeline` entry:

| Field | Type | Meaning |
|---|---|---|
| `channel` | string | `email`, `inapp`, `push` or `sms`. |
| `status` | string | Step outcome: one of `queued`, `sending`, `delivered`, `failed`, `bounced` (the API's delivery-log statuses, lower-cased). The delivery worker currently writes only `sending`, `delivered` and `failed`. |
| `provider` | string \| null | e.g. `socket` for in-app. |
| `providerMsgId` | string \| null | Provider-side id. |
| `durationMs` | number \| null | Attempt duration. |
| `attempt` | number | Attempt number, from 1. |
| `errorCode` | string \| null | Set when the step failed. |
| `errorMessage` | string \| null | Set when the step failed. |
| `timestamp` | string | Time of the step. |

**How to read the text result.** The text is tailored to the status:

| Situation | What the text says |
|---|---|
| `delivered` | Head line plus `Delivery timeline:` with one `- <channel>: <step>` line per step. A failed step (e.g. an earlier attempt that was later retried) is shown as a failure line instead: `- <channel> (attempt <n>): <errorMessage> [<errorCode>]`. |
| `partially_delivered` | Same as `delivered`: `Delivery timeline:` with one line per step, and each failed step as a failure line carrying its error, e.g. `- email (attempt 1): Email channel requires data.email field [<errorCode>]`. The failure line is the cause of the partial delivery. |
| `failed`, timeline non-empty | `Delivery failed:` with each failed attempt's channel, attempt number, error message and code, in the same failure-line form. |
| `failed`, timeline **empty** | No channel was attempted; most likely the recipient opted out of every channel this notification could use. Report it; **do not** call `update_user_preferences` to get it through (§6.3). |
| `queued`, future `scheduledAt` | Scheduled and not sent yet; expected. |
| `queued`, otherwise | Either not processed yet, or every channel was deferred to a digest — in which case it stays `queued` permanently and delivery appears as a separate summary notification (§6.4). Check at most once more. |
| `sending` | In progress, normal. Check at most once more. |

For `queued` and `sending`, any failed step already in the timeline is appended under
`Failed attempts so far:` as failure lines, so an error is never hidden whatever the status.

**Example — delivered**

```json
{"notificationId":"8ec34743-0e80-416a-bd1e-4ae1f31706f2"}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Notification 8ec34743-0e80-416a-bd1e-4ae1f31706f2 to user live-user-07798df0 (type build.finished) has status \"delivered\".\nDelivery timeline:\n- inapp: sending\n- inapp: delivered"}],
  "structuredContent": {
    "id":"8ec34743-0e80-416a-bd1e-4ae1f31706f2","userId":"live-user-07798df0","type":"build.finished","templateId":null,
    "status":"delivered","channels":["inapp"],"data":{"inappBody":"Build 07798df0 passed.","inappTitle":"Build finished"},
    "createdAt":"2026-10-26T21:33:05.900Z","scheduledAt":null,
    "deliveryTimeline":[
      {"channel":"inapp","status":"sending","provider":"socket","providerMsgId":null,"durationMs":null,"attempt":1,"errorCode":null,"errorMessage":null,"timestamp":"2026-10-26T21:33:05.944Z"},
      {"channel":"inapp","status":"delivered","provider":"socket","providerMsgId":"8ec34743-0e80-416a-bd1e-4ae1f31706f2","durationMs":3,"attempt":1,"errorCode":null,"errorMessage":null,"timestamp":"2026-10-26T21:33:05.947Z"}
    ]
  }
}
```

**Example — recipient opted out of everything**

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Notification fe03e2dc-f354-4f0a-8e65-1631516c8788 to user optout-07798df0 (type build.finished) has status \"failed\".\nNo channel was attempted for this notification, so nothing was delivered. The most likely cause is that the recipient has opted out of every channel this notification could use (or no channel resolved for it). This reflects the recipient's own preference, not a fault: report it to the user. Do NOT call update_user_preferences to turn a channel back on in order to get the message through; that would override the recipient's choice."}],
  "structuredContent": {"id":"fe03e2dc-f354-4f0a-8e65-1631516c8788","userId":"optout-07798df0","type":"build.finished","templateId":null,"status":"failed","channels":["inapp"],"data":{"inappBody":"You opted out.","inappTitle":"Hi"},"createdAt":"2026-10-26T21:33:14.198Z","scheduledAt":null,"deliveryTimeline":[]}
}
```

**Example — not found (error)**

```json
{"isError": true, "content": [{"type":"text","text":"The requested resource was not found. It either does not exist or belongs to another project (a different project than the one this API key is scoped to). Call list_notifications to find valid notification ids. Check the id and retry with a correct one; retrying the same id will fail again."}]}
```

---

### 4.3 `list_notifications`

**Purpose.** Recent notifications in the project, newest first, as summaries.

**When to use.** To find a notification id, to see what was sent to a user, or to find the digest
summary that delivered a permanently-`queued` notification. For the timeline of one notification,
use `get_notification`.

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `userId` | string | no | Min length 1. Only notifications to this user. |
| `type` | string | no | Min length 1. Only notifications of this type. |
| `status` | enum | no | One of `queued`, `sending`, `delivered`, `partially_delivered`, `failed` — the same lower-case values results show. The tool upper-cases it before calling the API, working around an API case bug (§7.2). |
| `limit` | integer | no | 1–100. Page size. The API default when omitted is 50. |
| `cursor` | string | no | Min length 1. The `pagination.cursor` from a previous result, with the same filters. Omit for the first page. |

There is no date-range filter. The REST contract documents `from`/`to`, but neither the SDK nor the
API implementation accepts them (§7.3). For counts over a period, use `get_analytics_overview`.

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `data` | array | Notifications on this page, newest first. Each: `id`, `userId`, `type`, `status` (as in §4.2), `channels` (string[]), `createdAt`, `scheduledAt` (string \| null). |
| `pagination.cursor` | string \| null | Pass back as `cursor` for the next page; `null` when there is none. (It is a timestamp — treat it as opaque.) |
| `pagination.hasMore` | boolean | `true` if another page exists. |

An empty `data` array is a valid result, not an error.

**Example — paginating**

```json
{"limit":1}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"1 notification(s) (id | user | type | status | channels | created):\n- b4abc412-495f-49a8-89d2-029f827730cc | user live-user-07798df0 | order.shipped | delivered | inapp | 2026-10-26T21:33:19.251Z\nMore results exist. For the next page, call list_notifications again with the same filters and cursor \"2026-10-26T21:33:19.251Z\"."}],
  "structuredContent": {"data":[{"id":"b4abc412-495f-49a8-89d2-029f827730cc","userId":"live-user-07798df0","type":"order.shipped","status":"delivered","channels":["inapp"],"createdAt":"2026-10-26T21:33:19.251Z","scheduledAt":null}],"pagination":{"cursor":"2026-10-26T21:33:19.251Z","hasMore":true}}
}
```

Next page: `{"limit":1,"cursor":"2026-10-26T21:33:19.251Z"}`. On the last page the text ends with
`This is the last page.`

---

### 4.4 `get_user_preferences`

**Purpose.** The explicit preference rules one end user has set.

**When to use.** To understand why a notification did or did not reach a channel, or before
changing a rule. **An empty list means every channel is enabled**, not that the user opted out.

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `userId` | string | yes | Min length 1. End-user id. Any string is valid; an unknown user simply has no rules. |

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `userId` | string | The user queried. |
| `preferences` | array | Explicit rules only. Each: `notificationType` (string, or `"*"`), `channel` (`email` \| `inapp` \| `push` \| `sms`), `enabled` (boolean), `frequency` (`INSTANT` \| `DIGEST`, optional — absent means `INSTANT`). |

**How a rule applies at send time**, for each of the project's default channels:

1. If a rule exists for this exact `notificationType` and channel, it decides.
2. Otherwise, if a `"*"` rule exists for the channel, it decides.
3. Otherwise the channel is **enabled**, `INSTANT`.

`enabled: false` drops the channel. `frequency: DIGEST` defers it to a digest (§6.4).

**Example — after one rule was set**

```json
{"userId":"optout-07798df0"}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Preference rules for user optout-07798df0 (type | channel | state | frequency):\n- type * | inapp | off | INSTANT\nHow rules apply: for each channel, a rule for the specific notification type overrides a \"*\" (all types) rule; a channel with no applicable rule is enabled by default. DIGEST batches that channel into a periodic summary instead of sending immediately. Only email and inapp have delivery providers today, so push and sms rules currently have no effect."}],
  "structuredContent": {"userId":"optout-07798df0","preferences":[{"notificationType":"*","channel":"inapp","enabled":false,"frequency":"INSTANT"}]}
}
```

---

### 4.5 `update_user_preferences`

**Purpose.** Create or change specific preference rules for one end user.

**When to use.** **Only** when the user, or someone acting for that end user, explicitly asked to
change that end user's notification preferences. Never to get a notification through to someone who
opted out — an opt-out is the end user's own choice.

**Semantics: a patch, not a replace.** Only the `(notificationType, channel)` rows named in the
call are created or updated. Every other rule the user has stays exactly as it was. Include only the
rules you were asked to change. There is no way to delete a rule; set `enabled: false` instead.

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `userId` | string | yes | Min length 1. |
| `preferences` | array | yes | At least 1 entry. The rules to write. |
| `preferences[].notificationType` | string | yes | Min length 1. A type, or `"*"` for all types. |
| `preferences[].channel` | enum | yes | One of `email`, `inapp`, `push`, `sms`. (`push`/`sms` are stored but have no effect — no provider.) |
| `preferences[].enabled` | boolean | yes | `true` allows the channel for that type; `false` turns it off. |
| `preferences[].frequency` | enum | no | `INSTANT` (default) or `DIGEST`. |

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `userId` | string | The user updated. |
| `updated` | number | Number of rules written (equals the number submitted). |

**Timing.** A change applies from the next send, except that a `"*"` change can take up to 5
minutes to reach specific notification types whose preferences were recently cached (the text says
so when relevant).

**Example — adding a second rule leaves the first untouched (verified live)**

```json
{"userId":"optout-07798df0","preferences":[{"notificationType":"build.finished","channel":"email","enabled":true,"frequency":"DIGEST"}]}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Updated 1 rule for user optout-07798df0. All other rules for this user were left untouched. Call get_user_preferences to see the full set."}],
  "structuredContent": {"userId":"optout-07798df0","updated":1}
}
```

A subsequent `get_user_preferences` returned both the earlier `* | inapp | off` rule and the new
`build.finished | email | enabled | DIGEST` rule.

---

### 4.6 `list_templates`

**Purpose.** Every template in the project, as summaries (no content, no variables).

**When to use.** To discover a `templateId`. Then call `get_template` before sending with it.

**Input.** None — pass `{}`.

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `templates` | array | Each: `id`, `name`, `type` (the notification type it is for), `createdAt`, `updatedAt`. Empty if none exist. |

**Example**

```json
{
  "isError": false,
  "content": [{"type":"text","text":"1 template(s) (id | name | type | updated):\n- 002a67b7-d9cb-488f-8db0-03b70355014f | live-07798df0 | type order.shipped | updated 2026-10-26T21:33:10.042Z\nThis list has no template content or variables; call get_template with an id to see them."}],
  "structuredContent": {"templates":[{"id":"002a67b7-d9cb-488f-8db0-03b70355014f","name":"live-07798df0","type":"order.shipped","createdAt":"2026-10-26T21:33:10.042Z","updatedAt":"2026-10-26T21:33:10.042Z"}]}
}
```

With no templates: `{"templates":[]}` and the text `No templates exist in this project yet. This is
not an error; a notification can still be sent without a template.`

---

### 4.7 `get_template`

**Purpose.** One template's full content plus the list of `{{variables}}` it uses.

**When to use.** Always before `send_notification` with a `templateId`, to know what to put in
`data`.

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `templateId` | string | yes | Min length 1. From `list_templates`. |

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `id`, `projectId`, `name`, `type` | string | Identity. |
| `emailSubject`, `emailHtml`, `emailText` | string \| null | Email content; all `null` if the template has no email content. |
| `inappTitle`, `inappBody`, `inappActionUrl` | string \| null | In-app content; all `null` if none. |
| `createdAt`, `updatedAt` | string | Timestamps. |
| `variables` | string[] | Names of every `{{name}}` placeholder across all six content fields, deduplicated, in order of first appearance. Names match `\w+` (letters, digits, underscore). **Supply every one in `data`.** |

**Example**

```json
{"templateId":"002a67b7-d9cb-488f-8db0-03b70355014f"}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Template 002a67b7-d9cb-488f-8db0-03b70355014f \"live-07798df0\" (type order.shipped) has content for: inapp. The full content is in the structured result.\nVariables: orderNumber, firstName.\nEvery one of these must be supplied in send_notification's `data`. A variable that is missing is NOT an error: it is silently rendered as empty text (e.g. \"Your order  has shipped\") and the recipient receives the broken message."}],
  "structuredContent": {"id":"002a67b7-d9cb-488f-8db0-03b70355014f","projectId":"seed-project","name":"live-07798df0","type":"order.shipped","emailSubject":null,"emailHtml":null,"emailText":null,"inappTitle":"Order {{orderNumber}} shipped","inappBody":"Hi {{firstName}}, order {{orderNumber}} is on its way.","inappActionUrl":null,"createdAt":"2026-10-26T21:33:10.042Z","updatedAt":"2026-10-26T21:33:10.042Z","variables":["orderNumber","firstName"]}
}
```

A 404 here gets the not-found text with the hint `Call list_templates to find valid template ids.`
(§5).

---

### 4.8 `get_analytics_overview`

**Purpose.** Delivery totals for the project over a period.

**When to use.** "How many sends failed yesterday?", "what is our in-app delivery rate?".

**Input**

| Field | Type | Required | Constraints / meaning |
|---|---|---|---|
| `from` | string | no | ISO 8601 start, e.g. `2026-10-01T00:00:00.000Z`. Omitted: the beginning of time (`1970-01-01T00:00:00.000Z`). Non-ISO values (e.g. `"yesterday"`) are rejected by the API with a `VALIDATION_ERROR`. |
| `to` | string | no | ISO 8601 end. Omitted: now. |
| `channel` | enum | no | One of `email`, `inapp`, `push`, `sms`. Restrict to one channel. |

**Output (`structuredContent`)**

| Field | Type | Meaning |
|---|---|---|
| `period.from`, `period.to` | string | The period actually covered (defaults filled in). |
| `totals.sent` | number | Terminal delivery events (delivered + failed + bounced) — per channel attempt, not per notification. |
| `totals.delivered` | number | Delivered. |
| `totals.failed` | number | Failed, **including bounced**. |
| `totals.deliveryRate` | number | `delivered / sent`, 0 to 1. `0` when `sent` is 0. |
| `byChannel` | object | Keyed by channel name; each `{sent, delivered, failed}`. Channels with no activity are absent. |

A notification that was never attempted (opted out, §6.3) or is still `queued` contributes nothing.

**Example — all time**

```json
{}
```

```json
{
  "isError": false,
  "content": [{"type":"text","text":"Delivery analytics from 1970-01-01T00:00:00.000Z to 2026-10-26T21:33:14.109Z:\nTotals: sent 2, delivered 2, failed 0; delivery rate 100%.\nBy channel:\n- inapp: sent 2, delivered 2, failed 0\nCounts are terminal delivery events only; bounced deliveries are counted as failed."}],
  "structuredContent": {"period":{"from":"1970-01-01T00:00:00.000Z","to":"2026-10-26T21:33:14.109Z"},"totals":{"sent":2,"delivered":2,"failed":0,"deliveryRate":1},"byChannel":{"inapp":{"sent":2,"delivered":2,"failed":0}}}
}
```

**Example — empty window**

```json
{"from":"2026-10-01T00:00:00.000Z","to":"2026-10-02T00:00:00.000Z"}
```

Text: `Delivery analytics from 2026-10-01T00:00:00.000Z to 2026-10-02T00:00:00.000Z: no delivery
activity in this period.` — a valid result, not an error.

---

## 5. Error contract

Every failure returns `isError: true` and one text item that states **what happened, why, and what
to do next**, including whether retrying can help. A message never contains the API key (any
`nfy_live_…`/`nfy_test_…` string in a server message is replaced with `[redacted]`), a stack trace,
or an HTTP-status-only summary.

The underlying SDK has already retried before any of these reach you: up to **3 attempts in total**
with exponential backoff, on network errors and on HTTP 429, 500, 502, 503 and 504. It does not
retry other 4xx responses.

The mapping, as implemented in `packages/mcp/src/errors.ts`, is by the API's error `code`:

| Code | HTTP | Retryable? | What the model is told |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | after fixing | `The request was rejected because some parameters are invalid:` then one `- <field>: <reason>` line per failing field (from the API's `details[]`), then `Fix these parameters and retry. Retrying unchanged will fail the same way.` |
| `UNAUTHORIZED` | 401 | **no** | The API key was rejected; a server configuration problem the agent cannot fix. Ask the user to check `NOTIFYRE_API_KEY`. `Do not retry.` |
| `FORBIDDEN` | 403 | **no** | The key lacks access to this operation; not retryable. |
| `NOT_FOUND` | 404 | with a different id | Does not exist **or belongs to another project** (the API deliberately does not distinguish). Matched on the exact tool name: `get_notification` adds `Call list_notifications to find valid notification ids.`; `get_template` adds `Call list_templates to find valid template ids.`; every other tool (including `send_notification`) gets no list hint. Retrying the same id fails again. |
| `CONFLICT` | 409 | after resolving | The server's own conflict message; resolve before retrying. (No exposed tool is expected to produce this.) |
| `UNPROCESSABLE` | 422 | **depends — two opposite cases, split on the message** | (a) Message mentions "template" (the API's `Template not found`): the `templateId` is not in this project; call `list_templates`, fix it, retry — **recoverable**. (b) Any other 422: treated as "the user has opted out of every channel" — **terminal**; `Do not call update_user_preferences to re-enable a channel to work around it`; report that the recipient cannot be notified. See the note below. |
| `RATE_LIMITED` | 429 | later | The project exceeded 100 requests/minute; already attempted 3 times; wait at least a minute and avoid further calls until then. |
| `INTERNAL_ERROR` | 5xx | reads: later; sends: one identical retry | Reads: `The Notifyre API failed with a server-side error. The request was attempted 3 times. This is not fixable by changing parameters; retry later, and if it persists tell the user the service is having problems.` `send_notification`: `The Notifyre API failed with a server-side error. The request was attempted 3 times. This is not fixable by changing parameters.` then the **uncertain-send text** below — no "retry later". |
| any other code, incl. `UNKNOWN_ERROR`, with HTTP status 0 or ≥ 500 | — | uncertain | Reads: `The Notifyre API returned an error that could not be interpreted, so the outcome is unknown. Retrying may succeed.` `send_notification`: `The Notifyre API returned an error that could not be interpreted.` then the **uncertain-send text** below. |
| any other code, incl. `UNKNOWN_ERROR`, with HTTP 4xx | — | **not unchanged** | `The request was rejected and not processed (HTTP <status>): <message>. Do not retry it unchanged…` |
| network failure / timeout (no HTTP response) | — | yes | `The Notifyre API is unreachable (<reason>). This is likely a network problem or timeout, not a problem with the parameters.` For reads: `Retrying later is safe.` For `send_notification`: the **network send caveat** below. |
| tool input schema violation, including an unlisted field | — | after fixing | Produced by the MCP SDK before any request, as an `isError: true` tool result (not a JSON-RPC error): `Input validation error: Invalid arguments for tool <name>: <field>: <reason>`, or `... Unrecognized key: "<field>"` for a field the schema does not list (§4). |

**The uncertain-send text** (appended to `INTERNAL_ERROR` and to status-0/≥500 unknown errors on
`send_notification`):

> The outcome of this attempt is uncertain: the notification may or may not have been accepted for
> delivery. An identical retry (exactly the same arguments) is safe, because the idempotency key
> deduplicates it.

followed, when `idempotencyKey` was **derived** (omitted by the caller), by:

> If an identical retry fails the same way, stop and tell the user the service is having problems.

or, when the caller supplied an **explicit** `idempotencyKey`, by:

> You supplied an explicit idempotencyKey: if this key was already used for a send more than 24
> hours ago, the API rejects it on every attempt. So retry at most once; if it fails again, stop and
> report the failure to the user. Choose a new key only if this is genuinely a different
> notification.

The adapter keys this on whether the caller chose the key, because the API's 500 body is always the
generic `An unexpected error occurred` and cannot be told apart from a real outage (§7.1).

**The network send caveat** (appended to network failures on `send_notification`): *"This was a
send, so the notification may or may not have been delivered. Retrying with exactly the same
arguments, on the same UTC day, is safe, because the idempotency key deduplicates it. A retry with
different arguments is a new notification and can send a second one."*

Both "safe" claims hold only when the retry uses **exactly the same arguments** on the same UTC
day, because the derived key is then identical (§6.1). A reworded retry, or one that crosses UTC
midnight, produces a different key and can send a second notification.

**Note on 422 "no channels".** The REST contract lists "no channels enabled" as a 422. In practice
the API never returns it: whether any channel survives the recipient's preferences is decided
*asynchronously* by the delivery worker, after the send has already been accepted with 202. The
opt-out policy therefore lives primarily in `get_notification` (status `failed`, empty timeline,
§6.3). The 422 branch (b) is kept as a defensive fallback so that, if the API ever starts returning
it, the do-not-override instruction is already there.

Real examples from the live run:

```
[401] The Notifyre API rejected the API key. This is a server configuration problem, not something you can fix by changing parameters. Ask the user to check NOTIFYRE_API_KEY in the MCP server configuration. Do not retry.

[400] The request was rejected because some parameters are invalid:
- from: from must be a valid ISO 8601 date string
Fix these parameters and retry. Retrying unchanged will fail the same way.

[network, send] The Notifyre API is unreachable (fetch failed). This is likely a network problem or timeout, not a problem with the parameters. This was a send, so the notification may or may not have been delivered. Retrying with exactly the same arguments, on the same UTC day, is safe, because the idempotency key deduplicates it. A retry with different arguments is a new notification and can send a second one.
```

---

## 6. Behaviours that are not obvious

### 6.1 Derived idempotency key

The API requires an idempotency key on every send and returns the original notification (with
`duplicate: true`) when a key repeats. Requiring a model to invent a *stable* key is unreliable — a
fresh random key on a retry notifies a person twice — so the tool makes the key optional and derives
one when omitted:

```
idempotencyKey = "mcp-" + sha256( canonical JSON of {
  userId, type, templateId, data, scheduledAt, utcDay: <current UTC date, YYYY-MM-DD>
})
```

Object keys are sorted recursively before hashing, so key order inside `data` does not matter.

Consequences:

- An identical call repeated **on the same UTC day** returns the original with `duplicate: true`;
  nothing new is sent. This is the safe default for blind retries.
- An identical call on a **later UTC day** is a new notification (so a daily "your report is ready"
  works).
- A retry that straddles UTC midnight is treated as new, and can therefore send twice.
- To deliberately re-send identical content on the same day, change something meaningful or pass an
  explicit key.
- An **explicit** key must identify exactly one notification, forever: never reuse it for a
  different notification, and never replay it more than 24 hours after first use (§7.1 explains
  why that fails permanently). The derived key cannot hit that failure, because a UTC day is never
  longer than the API's 24-hour dedup window.

### 6.2 Delivery always follows the recipient's preferences

The REST API accepts a `channels` array that forces delivery to specific channels. That override
skips preference routing **entirely** — a user who disabled email would get the email anyway. This
tool deliberately does not expose it. Every send goes to the project's default channels minus the
ones the recipient disabled, so a send through this tool cannot force a channel past a rule. That
much is enforced by the tool's shape.

What is *not* enforced, only instructed in the tool descriptions: an agent can still call
`update_user_preferences` to turn a channel back on, and it can still send under a different `type`
(one with no matching rule) or to a different `userId`. Each of those would get a message past an
opt-out, and the tools tell the agent never to do any of them for that purpose:
`update_user_preferences` only when the user (or someone acting for that end user) explicitly asked
to change preferences, and `send_notification` with the `type` that genuinely describes the
notification. (Developers can still force channels through the SDK or REST API.) A consequence of
the missing `channels` input: an agent cannot ask for "email only".

### 6.3 A send to a user who opted out of everything is accepted, then fails

If every one of the project's default channels is disabled for the recipient, `send_notification`
still succeeds (status `queued`, the default channels listed). The worker then resolves no channels
and marks the notification `failed` without attempting anything. `get_notification` shows status
`failed` with an **empty `deliveryTimeline`**, and its text says the recipient most likely opted out,
to report that, and **not** to call `update_user_preferences` to turn a channel back on. Verified
live: rule `* | inapp | enabled false` → send → ~5 s later `failed`, `deliveryTimeline: []`.

### 6.4 `queued` can be permanent

If every channel that survives the recipient's preferences has `frequency: DIGEST`, the original
notification is never updated after acceptance: it stays `queued` **forever**. Its content is
delivered later as part of a **separate**, newly created summary notification for the same user
(text like `3 new order.shipped updates`), which `list_notifications` with that `userId` will show.
Do not poll the original waiting for it to change.

A `queued` notification with a future `scheduledAt` is simply waiting; it moves on at that time.

### 6.5 Missing template variables are silent

Template rendering substitutes `{{name}}` from `data`. A variable that is absent from `data`
renders as an empty string with no error, and the broken message is delivered (verified live: a
send to the template `Hi {{firstName}}, order {{orderNumber}} is on its way.` with only
`orderNumber` in `data` was accepted and reached status `delivered` with no error anywhere; per `template.renderer.ts` the
recipient got "Hi , order A-100 is on its way."). Substituted values are HTML-escaped. Always call `get_template` and supply every name in `variables`.

### 6.6 Email needs `data.email`

The email channel takes its recipient address from `data.email`. Without it, an email attempt fails
with `Email channel requires data.email field` in the timeline. Inline email content uses
`data.emailSubject` and `data.emailHtml`; an inline email send without both also fails
(`Email requires subject and html content`).

### 6.7 Preference updates are a patch

`update_user_preferences` upserts exactly the rows it is given, keyed on
`(userId, notificationType, channel)`, inside one transaction, and never deletes others (verified
in `apps/api/src/modules/preferences/preferences.service.ts`, `upsertMany`, and live in §4.5). There
is no read-merge-write in the adapter because none is needed.

---

## 7. Known issues in the underlying API

These are defects in `apps/api`, found while building and validating this server. They are recorded
here because they change how a caller should use the tools. None is fixed in the API (changing it
was out of scope); §7.1 is mitigated by the derived key and the send error text, §7.2 is worked
around inside the tool, and §7.3 simply means the filter does not exist.

### 7.1 Reusing an explicit `idempotencyKey` after 24 hours fails permanently with a 500

The API's dedup lookup is a Redis entry with a **24-hour TTL**, but the database also has a
**permanent** unique constraint on `(projectId, idempotencyKey)`, and nothing catches the
constraint violation. So a key replayed after its cache entry expires skips the dedup path, hits the
constraint, and returns `500 INTERNAL_ERROR` — every time, forever. The response body is the
generic `An unexpected error occurred`, indistinguishable from a real server fault, so the tool
cannot detect this case; instead, any 500 on a send with an explicit key carries an
at-most-one-retry instruction (§5).

Reproduced live by deleting the Redis entry (`keyv::keyv:nfy:dedup:seed-project:<key>`) to simulate
expiry and replaying the same explicit key: three attempts, all 500 (`Unique constraint failed on
the fields: (project_id, idempotency_key)` in the API log), surfaced as:

```
The Notifyre API failed with a server-side error. The request was attempted 3 times. This is not fixable by changing parameters. The outcome of this attempt is uncertain: the notification may or may not have been accepted for delivery. An identical retry (exactly the same arguments) is safe, because the idempotency key deduplicates it. You supplied an explicit idempotencyKey: if this key was already used for a send more than 24 hours ago, the API rejects it on every attempt. So retry at most once; if it fails again, stop and report the failure to the user. Choose a new key only if this is genuinely a different notification.
```

What to do: never reuse an explicit key. Derived keys (§6.1) are immune. Recommended API fix: catch
Prisma error `P2002` in `NotificationsService.send()` and return the existing notification as
`duplicate: true`.

### 7.2 The API's `status` filter on `GET /v1/notifications` is case-sensitive (worked around)

The API stores statuses in upper case (`DELIVERED`), returns them in lower case (`delivered`), and
filters on the raw query value. Its documented lower-case filter values therefore match nothing:
`?status=delivered` → `[]`, `?status=DELIVERED` → results (verified live). **The tool works around
this**: it accepts the lower-case values results use and sends `status.toUpperCase()` to the API.
Verified live after the change: `status: "delivered"` returned the three delivered notifications,
`failed` the one failed, `queued` the one scheduled. Recommended API fix: normalise the filter in
`NotificationsService.findAll()` (`status: query.status.toUpperCase()`); the tool's workaround keeps
working after that fix.

### 7.3 `list_notifications` has no date range

`docs/api-contract.md` lists `from`/`to` query parameters for `GET /v1/notifications`, but **the API
never implemented them** — `notifications.controller.ts`'s `findAll` reads only `userId`, `type`,
`status`, `limit` and `cursor` — and the SDK's `ListNotificationsQuery` doesn't expose them either.
It is an API gap, not only an SDK one. The tool
therefore has no time filter. Page with `cursor` (results are newest first), or use
`get_analytics_overview` for counts over a period.

---

## 8. What is deliberately not exposed, and why

| Capability | Status | Reason |
|---|---|---|
| API-key create / list / revoke, project creation | **Unreachable by any API-key caller** | These routes became session-only (dashboard login) on 2026-08-18, and the SDK's `ApiKeysResource` and `Notifyre.createProject()` were removed the same day. A server-to-server caller holding an API key cannot reach them at all; the SDK this server uses was already narrower than the API before the server existed. An agent must never mint or revoke credentials in any case. |
| `POST /v1/widget/token` (mint a widget JWT for a user) | Excluded | It issues a user-scoped credential for any `userId` the caller names. Credential issuance is not a notification task. |
| Template create / update / delete | Excluded | These change project configuration, not the agent's task. Delete also returns 409 when a template is in use — state an agent has no business navigating. `list_templates` + `get_template` cover the legitimate need: discovering and correctly filling a template. |
| `GET /v1/analytics/timeseries` | Excluded | Bucketed data for charts. `get_analytics_overview` with `from`/`to` answers the questions an agent asks. |
| `GET /v1/projects/me` (which project is this key for?) | Excluded | A human debugging question, not an agent action — see [Troubleshooting](#9-troubleshooting). |
| Everything under `/v1/auth` | Excluded | Dashboard session auth; structurally inapplicable to an API key. |
| `channels` on `send_notification` | Excluded | Bypasses the recipient's preferences (§6.2). |
| Deleting a preference rule | Not offered | Setting `enabled: false` is the meaningful operation; offering delete invites deleting something while trying to disable it. |
| MCP Resources, Prompts, HTTP transport | Not built | Tools are the whole surface; remote hosting would need real auth and a separate threat model. |

---

## 9. Troubleshooting

**The client shows the server as failed / disconnected immediately.** Run the command by hand:
`NOTIFYRE_API_KEY=… NOTIFYRE_BASE_URL=http://localhost:3001/v1 node packages/mcp/dist/index.js`.
A configuration problem prints an `[notifyre-mcp] ERROR …` line on stderr naming the variable and
exits with code 1. A healthy start prints
`[notifyre-mcp] INFO notifyre MCP server running on stdio (api: <base url>)` on stderr and then waits
for input. If `dist/index.js` is missing, build first (see the package README).

**stdout vs stderr.** On stdio, stdout *is* the JSON-RPC channel. The server writes every diagnostic
to stderr; anything else written to stdout (a stray `console.log` in a change you made) corrupts the
protocol stream and breaks the session in confusing ways. Look for server logs in your client's MCP
log (Claude Desktop on macOS typically writes them to `~/Library/Logs/Claude/mcp-server-notifyre.log`).

**Every call returns the 401 "rejected the API key" text.** The key has the right prefix but the
API does not accept it: it was revoked, it belongs to a different environment (a local seed key
against production, or vice versa), or it was mistyped. Locally, re-run `npm run db:seed` — it
issues a fresh key and invalidates the previous seed key. To check which project a key belongs to
(this is the `projects.getCurrent` question the server intentionally doesn't answer):

```bash
curl -s -H "Authorization: Bearer $NOTIFYRE_API_KEY" http://localhost:3001/v1/projects/me
```

**Every call says "The Notifyre API is unreachable".** `NOTIFYRE_BASE_URL` is wrong or the API is
not running. Check `curl http://localhost:3001/v1/status` reports `"status":"operational"`. Port
3000 is the dashboard, not the API. The base URL must include `/v1`.

**A send was accepted but never delivered.** Call `get_notification` once. Empty timeline +
`failed` = recipient opted out (§6.3). `queued` with no timeline = scheduled, still processing, or
fully digested (§6.4). A failed `email` step with `requires data.email` = §6.6. Locally, nothing is
delivered if the API process (which also runs the worker) is not running.

**Rate limited.** The API allows 100 requests/minute per project across every caller using that
project's keys, not just this server.
