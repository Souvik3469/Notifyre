# Notifyre MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `packages/mcp`, a stdio Model Context Protocol server exposing eight Notifyre tools to LLM agents, whose error contract tells a model what to do next.

**Architecture:** A thin adapter over the existing `@notifyre/sdk`. One module per concern — config, error mapping, idempotency, logging — and one file per tool, registered into a single `McpServer` by a registry module that the entry point connects to a `StdioServerTransport`. No HTTP of its own, no state, no changes to `apps/api`.

**Tech Stack:** TypeScript (strict, CommonJS — matching `packages/sdk`), `@modelcontextprotocol/server@2.4.0`, `zod@^4.2`, `@notifyre/sdk` (workspace), jest + ts-jest.

**Spec:** `docs/superpowers/specs/2026-10-26-notifyre-mcp-server-design.md`

## Global Constraints

- **stdout is the JSON-RPC channel.** Every diagnostic goes to **stderr**. No `console.log` anywhere in this package, ever.
- Strict TypeScript, no `any`. Use `unknown` and narrow. Explicit return types on exported functions.
- Files `kebab-case.ts`. Tests colocated as `*.spec.ts` (matching `packages/sdk`'s `testRegex`, which overrides the repo's general `*.test.ts` guidance).
- Relative imports (`../errors`), matching `apps/api` and `packages/sdk`. No `@/*` alias.
- Never log, echo, or include the API key in any output, error, or test fixture.
- `NOTIFYRE_API_KEY` and `NOTIFYRE_BASE_URL` are both **required**; no default base URL.
- The local API binds **3001** (`apps/api/src/main.ts`). 3000 is the dashboard.
- Eight tools exactly. No tool for API keys, project creation/mutation, widget tokens, template writes, analytics timeseries, or anything under `/v1/auth`.
- `registerTool`'s non-deprecated overload requires `inputSchema`/`outputSchema` to be a **wrapped `z.object({...})`**, not a raw shape. Raw shapes hit the deprecated overload.
- Tool annotation fields are `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`.
- Every tool returns `{ content: [{ type: 'text', text }], structuredContent }`; errors return the same plus `isError: true`.

## Review Focus

Input classes the spec implies but no task's happy-path tests would otherwise exercise. Each has its test assigned to the task that owns the code.

1. **API key leaking into an error string.** A `NotifyreApiError` message or a thrown network error could carry the configured key or a full URL containing it. Expected: no error text ever contains the key. → Task 2.
2. **Non-primitive and reordered `data` values in the idempotency hash.** `data` is free-form JSON; nested objects and arrays must canonicalise stably, and two objects differing only in key insertion order must produce the same key. Expected: stable hash. → Task 3.
3. **Empty result sets.** A project with no notifications, no templates, or a user with no preference rows. Expected: a successful result whose text says plainly that nothing was found, never an error and never an empty string a model will misread. → Tasks 5 and 6.
4. **`limit` above the API's maximum.** `GET /v1/notifications` caps `limit` at 100; a model asked for "all notifications" will try 500. Expected: the schema rejects it with a message naming the maximum, rather than the API returning a `VALIDATION_ERROR` for something the schema could have caught. → Task 5.
5. **A `404` on a correct-looking ID.** The API returns `404` both for a nonexistent notification and for one belonging to another project. Expected: the error says both, so a model does not loop re-checking an ID that is actually fine. → Task 2.

---

### Task 1: Package scaffold, config, and stderr logger

**Files:**
- Create: `packages/mcp/package.json`, `packages/mcp/tsconfig.json`, `packages/mcp/.env.example`, `packages/mcp/.gitignore`
- Create: `packages/mcp/src/config.ts`, `packages/mcp/src/logger.ts`
- Test: `packages/mcp/src/config.spec.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `loadConfig(env: NodeJS.ProcessEnv): McpConfig` where `interface McpConfig { apiKey: string; baseUrl: string }`; throws `ConfigError` (a plain `Error` subclass exported from `config.ts`) on invalid input. `logError(message: string): void` and `logInfo(message: string): void` in `logger.ts`, both writing to `process.stderr`.

Mirror `packages/sdk/package.json` and its tsconfig: `private: true`, `main`/`types` into `dist`, jest preset `ts-jest`, `testEnvironment: node`, `rootDir: src`, `testRegex: ".*\\.spec\\.ts$"`. Dependencies: `@modelcontextprotocol/server@^2.4.0`, `zod@^4.2.0`, `@notifyre/sdk` (`"*"`, workspace). Add a `bin` entry pointing at `dist/index.js` so the Claude Desktop config block can invoke it. No `turbo.json` change is needed — tasks match by name across all workspaces.

- [ ] **Step 1: Write the failing tests** in `config.spec.ts`

```ts
test('returns config when both variables are set', () => {
  const c = loadConfig({ NOTIFYRE_API_KEY: 'nfy_test_abc', NOTIFYRE_BASE_URL: 'http://localhost:3001/v1' })
  expect(c).toEqual({ apiKey: 'nfy_test_abc', baseUrl: 'http://localhost:3001/v1' })
})

test('throws naming the missing variable', () => {
  expect(() => loadConfig({ NOTIFYRE_BASE_URL: 'http://localhost:3001/v1' }))
    .toThrow(/NOTIFYRE_API_KEY/)
})

test('throws when base url is missing, without defaulting', () => {
  expect(() => loadConfig({ NOTIFYRE_API_KEY: 'nfy_test_abc' })).toThrow(/NOTIFYRE_BASE_URL/)
})

test('rejects an api key with an unrecognised prefix', () => {
  expect(() => loadConfig({ NOTIFYRE_API_KEY: 'sk_live_abc', NOTIFYRE_BASE_URL: 'http://x/v1' }))
    .toThrow(/nfy_live_|nfy_test_/)
})

test('error messages never contain the key value', () => {
  try {
    loadConfig({ NOTIFYRE_API_KEY: 'nfy_live_SECRETVALUE', NOTIFYRE_BASE_URL: 'not a url' })
  } catch (e) {
    expect((e as Error).message).not.toContain('SECRETVALUE')
  }
})
```

Also assert `loadConfig` rejects a `baseUrl` that is not a parseable absolute URL.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest config`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `loadConfig` and the logger**

Validate with zod. Each failure message names the variable and how to set it. The base-URL check uses `new URL()`. Build the error message from the variable *name* only — never interpolate a value.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/mcp && npx jest config`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/mcp
git commit -m "feat(mcp): package scaffold, config loader and stderr logger"
```

---

### Task 2: The error mapper

The core claim of the project. Build it before any tool.

**Files:**
- Create: `packages/mcp/src/errors.ts`
- Test: `packages/mcp/src/errors.spec.ts`

**Interfaces:**
- Consumes: `NotifyreApiError` from `@notifyre/sdk`.
- Produces: `toolError(error: unknown, context: ToolErrorContext): CallToolResult` where `interface ToolErrorContext { tool: string; isSend?: boolean }`. Returns `{ content: [{ type: 'text', text }], isError: true }`. Also exports `describeError(error: unknown, context: ToolErrorContext): string` for direct assertion in tests.

Message structure for every branch, in order: **what happened, why, what to do next**, with retryability stated in words. Map by `error.code`, per the spec's table:

| `code` | Must say |
|---|---|
| `VALIDATION_ERROR` | each `details[]` field and message; fix and retry |
| `UNAUTHORIZED` | server config problem, check `NOTIFYRE_API_KEY`, **do not retry** |
| `FORBIDDEN` | key lacks access, not retryable |
| `NOT_FOUND` | does not exist **or belongs to another project**; for notifications, suggest `list_notifications` |
| `UNPROCESSABLE` | see the split below |
| `CONFLICT` | the server's own message |
| `RATE_LIMITED` | 100/min exhausted, already retried, wait before retrying |
| `INTERNAL_ERROR` | server-side, already retried 3×, not fixable by changing parameters |
| `UNKNOWN_ERROR` | outcome unknown; apply the send caveat |
| non-`NotifyreApiError` (network/timeout) | API unreachable; if `isSend`, **may or may not have been delivered**, retry is safe because the idempotency key dedups |

**The 422 split** keys off the server's message: a message matching `/template/i` is the recoverable case (fix `templateId`, call `list_templates`); anything else — including the no-channels case — gets the terminal message that explicitly instructs **not** to call `update_user_preferences` to re-enable a channel.

- [ ] **Step 1: Write the failing tests** in `errors.spec.ts`

One test per row above asserting the distinguishing phrase and the correct retryability word. Plus these four, which are Review Focus items 1 and 5 and the spec's policy test:

```ts
test('no-channels 422 forbids re-enabling preferences', () => {
  const e = new NotifyreApiError(422, 'UNPROCESSABLE', 'No channels enabled for this user')
  const text = describeError(e, { tool: 'send_notification', isSend: true })
  expect(text).toMatch(/opted out|no channels/i)
  expect(text).toMatch(/do not.*update_user_preferences/i)
})

test('template-not-found 422 is recoverable and points at list_templates', () => {
  const e = new NotifyreApiError(422, 'UNPROCESSABLE', 'Template not found')
  expect(describeError(e, { tool: 'send_notification' })).toMatch(/list_templates/)
})

test('404 states the other-project possibility', () => {
  const e = new NotifyreApiError(404, 'NOT_FOUND', 'Not found')
  expect(describeError(e, { tool: 'get_notification' })).toMatch(/another project|different project/i)
})

test('never leaks an api key present in the underlying message', () => {
  const e = new NotifyreApiError(401, 'UNAUTHORIZED', 'Invalid key nfy_live_SECRET')
  expect(describeError(e, { tool: 'get_notification' })).not.toContain('nfy_live_SECRET')
})
```

The leak test drives a redaction pass over any server-supplied message before it is interpolated: replace `/nfy_(live|test)_[A-Za-z0-9]+/g` with `[redacted]`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest errors`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `describeError` and `toolError` in `errors.ts`**

Switch on `code` for `NotifyreApiError`, fall through to the network branch otherwise. Redact before interpolating any server message.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/mcp && npx jest errors`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/mcp/src/errors.ts packages/mcp/src/errors.spec.ts
git commit -m "feat(mcp): actionable error contract with 422 policy split"
```

---

### Task 3: Idempotency key derivation

**Files:**
- Create: `packages/mcp/src/idempotency.ts`
- Test: `packages/mcp/src/idempotency.spec.ts`

**Interfaces:**
- Produces: `deriveIdempotencyKey(input: SendNotificationInput): string` — a `mcp-` prefixed hex SHA-256 digest of the canonicalised semantic content (`userId`, `type`, `templateId`, `channels`, `data`, `scheduledAt`).

- [ ] **Step 1: Write the failing tests**

```ts
test('is stable across object key ordering', () => {
  const a = { userId: 'u1', type: 't', data: { a: 1, b: 2 } }
  const b = { userId: 'u1', type: 't', data: { b: 2, a: 1 } }
  expect(deriveIdempotencyKey(a)).toBe(deriveIdempotencyKey(b))
})

test('differs when semantic content differs', () => {
  expect(deriveIdempotencyKey({ userId: 'u1', type: 't', data: {} }))
    .not.toBe(deriveIdempotencyKey({ userId: 'u2', type: 't', data: {} }))
})

test('canonicalises nested objects and arrays stably', () => {
  const a = { userId: 'u', type: 't', data: { o: { y: 1, x: [1, { q: 1, p: 2 }] } } }
  const b = { userId: 'u', type: 't', data: { o: { x: [1, { p: 2, q: 1 }], y: 1 } } }
  expect(deriveIdempotencyKey(a)).toBe(deriveIdempotencyKey(b))
})

test('preserves array order as significant', () => {
  expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: { a: [1, 2] } }))
    .not.toBe(deriveIdempotencyKey({ userId: 'u', type: 't', data: { a: [2, 1] } }))
})

test('channels order is not significant', () => {
  const a = { userId: 'u', type: 't', data: {}, channels: ['email', 'inapp'] }
  const b = { userId: 'u', type: 't', data: {}, channels: ['inapp', 'email'] }
  expect(deriveIdempotencyKey(a)).toBe(deriveIdempotencyKey(b))
})
```

Tests 3 and 4 are Review Focus item 2.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest idempotency`
Expected: FAIL.

- [ ] **Step 3: Implement `deriveIdempotencyKey`**

Recursive canonical serialiser: sort object keys, preserve array order, then `createHash('sha256')` from `node:crypto`. Sort `channels` before hashing, since routing treats it as a set.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/mcp && npx jest idempotency`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/mcp/src/idempotency.ts packages/mcp/src/idempotency.spec.ts
git commit -m "feat(mcp): deterministic idempotency key derivation"
```

---

### Task 4: Server bootstrap and tool registry

**Files:**
- Create: `packages/mcp/src/server.ts`, `packages/mcp/src/index.ts`, `packages/mcp/src/tools/index.ts`
- Test: `packages/mcp/src/server.spec.ts`

**Interfaces:**
- Consumes: `loadConfig` (Task 1), `logError`/`logInfo` (Task 1).
- Produces: `createServer(config: McpConfig): McpServer` in `server.ts`, which constructs `new Notifyre(config.apiKey, { baseUrl: config.baseUrl })` and calls `registerAllTools(server, client)`. `registerAllTools(server: McpServer, client: Notifyre): void` in `tools/index.ts` — an array of registration functions, empty for now. `TOOL_NAMES: readonly string[]` exported from `tools/index.ts` for the exclusion test. `index.ts` is the executable entry: shebang, `loadConfig(process.env)`, `createServer`, `connect(new StdioServerTransport())`, and a top-level catch that `logError`s and exits non-zero.

Import `McpServer` from `@modelcontextprotocol/server` and `StdioServerTransport` from `@modelcontextprotocol/server/stdio`.

- [ ] **Step 1: Write the failing tests**

```ts
test('registers exactly the eight planned tools', () => {
  expect([...TOOL_NAMES].sort()).toEqual([
    'get_analytics_overview', 'get_notification', 'get_template',
    'get_user_preferences', 'list_notifications', 'list_templates',
    'send_notification', 'update_user_preferences',
  ])
})

test('registers nothing that mutates credentials or project config', () => {
  for (const name of TOOL_NAMES) {
    expect(name).not.toMatch(/api_key|apikey|create_project|update_project|widget|token|delete_template|create_template|update_template|timeseries/i)
  }
})
```

The second test is what keeps the exclusion decision from eroding. It must pass from Task 4 onward.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest server`
Expected: FAIL — `TOOL_NAMES` is empty.

- [ ] **Step 3: Implement the bootstrap**

Declare `TOOL_NAMES` as the literal eight-name list now; registration functions are added by Tasks 5–7. The first test passes immediately; `registerAllTools` fills in later. Add a comment at the top of `index.ts` stating the stdout/stderr rule.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/mcp && npx jest server`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/mcp/src/server.ts packages/mcp/src/index.ts packages/mcp/src/tools
git commit -m "feat(mcp): stdio server bootstrap and tool registry"
```

---

### Task 5: Notification read tools

**Files:**
- Create: `packages/mcp/src/tools/get-notification.ts`, `packages/mcp/src/tools/list-notifications.ts`
- Modify: `packages/mcp/src/tools/index.ts`
- Test: `packages/mcp/src/tools/get-notification.spec.ts`, `packages/mcp/src/tools/list-notifications.spec.ts`

**Interfaces:**
- Consumes: `toolError` (Task 2), `registerAllTools` (Task 4).
- Produces: `registerGetNotification(server: McpServer, client: Notifyre): void` and `registerListNotifications(server: McpServer, client: Notifyre): void`. Every later tool file follows this `register<ToolName>(server, client)` shape.

Establish the per-tool pattern here, since Tasks 6 and 7 repeat it: a wrapped `z.object` input schema with `.describe()` on every field, a wrapped `z.object` output schema, `annotations: { readOnlyHint: true }`, a handler that calls the SDK inside try/catch and returns `toolError(e, { tool })` on failure.

`list_notifications` accepts `userId`, `type`, `status`, `limit`, `cursor`, `from`, `to`. Constrain `limit` with `z.number().int().min(1).max(100)` and a `.describe()` naming the maximum. Expose the `cursor` from the response in the result text so a model can page deliberately rather than guess.

Tool descriptions must state that `get_notification` returns the delivery timeline and that `queued` is a normal, non-error state.

- [ ] **Step 1: Write the failing tests**

Mock the `Notifyre` client. Assert for each tool: a success returns `structuredContent` matching the SDK response and no `isError`; an SDK rejection returns `isError: true`. Plus the two Review Focus tests:

```ts
test('an empty list says so in words', async () => {
  // client.notifications.list resolves { data: [], pagination: { cursor: null, hasMore: false } }
  expect(result.content[0].text).toMatch(/no notifications/i)
  expect(result.isError).toBeUndefined()
})

test('rejects a limit above the API maximum, naming it', () => {
  const parsed = inputSchema.safeParse({ limit: 500 })
  expect(parsed.success).toBe(false)
  expect(JSON.stringify(parsed.error)).toMatch(/100/)
})
```

Export each tool's `inputSchema` from its module so the schema is directly testable.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest tools/`
Expected: FAIL.

- [ ] **Step 3: Implement both tools and wire them into `registerAllTools`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/mcp && npx jest`
Expected: PASS, all suites.

- [ ] **Step 5: Commit**

```bash
git add packages/mcp/src/tools
git commit -m "feat(mcp): get_notification and list_notifications tools"
```

---

### Task 6: Template, preference and analytics read tools

**Files:**
- Create: `packages/mcp/src/tools/list-templates.ts`, `get-template.ts`, `get-user-preferences.ts`, `get-analytics-overview.ts` (all under `src/tools/`)
- Modify: `packages/mcp/src/tools/index.ts`
- Test: one `*.spec.ts` beside each

**Interfaces:**
- Consumes: the Task 5 pattern and `toolError`.
- Produces: `registerListTemplates`, `registerGetTemplate`, `registerGetUserPreferences`, `registerGetAnalyticsOverview`, each `(server: McpServer, client: Notifyre): void`.

`get_template`'s description must state *why* it exists: `list_templates` returns no body, and this is how an agent discovers which `{{variables}}` a template expects before calling `send_notification`. `get_user_preferences`' description must state that a channel with no explicit row defaults to **enabled**, matching `routing.service.ts`'s read-side default — otherwise a model reading an empty list concludes the user is opted out of everything.

- [ ] **Step 1: Write the failing tests**

Success and error shape per tool, as Task 5. Plus Review Focus item 3 for the two that can legitimately come back empty:

```ts
test('a user with no preference rows is reported as all-channels-enabled, not opted out', async () => {
  // client.preferences.get resolves { userId: 'u1', preferences: [] }
  expect(result.content[0].text).toMatch(/default|enabled/i)
  expect(result.content[0].text).not.toMatch(/opted out|disabled/i)
})

test('an empty template list says so in words', async () => {
  expect(result.content[0].text).toMatch(/no templates/i)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest tools/`
Expected: FAIL.

- [ ] **Step 3: Implement all four tools and wire them in**

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/mcp && npx jest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/mcp/src/tools
git commit -m "feat(mcp): template, preference and analytics read tools"
```

---

### Task 7: The two write tools

**Files:**
- Create: `packages/mcp/src/tools/send-notification.ts`, `packages/mcp/src/tools/update-user-preferences.ts`
- Modify: `packages/mcp/src/tools/index.ts`
- Test: one `*.spec.ts` beside each

**Interfaces:**
- Consumes: `deriveIdempotencyKey` (Task 3), `toolError` (Task 2).
- Produces: `registerSendNotification`, `registerUpdateUserPreferences`, each `(server: McpServer, client: Notifyre): void`.

Both carry `annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }`.

`send_notification`: `idempotencyKey` is **optional**; when absent, derive it. Pass `isSend: true` to `toolError`. The description and the success text say **accepted for delivery**, never "sent" or "delivered", name the returned status, and state that confirmation via `get_notification` should be at most once, after a delay, only when the user asked — never polled.

`update_user_preferences`: pass the named rules straight through to `client.preferences.set()`. No read-merge-write. The description states that only the named `(notificationType, channel)` rows are affected and all others are left untouched.

- [ ] **Step 1: Write the failing tests**

```ts
test('derives an idempotency key when none is given', async () => {
  await handler({ userId: 'u1', type: 'build.done', data: {} })
  expect(client.notifications.send).toHaveBeenCalledWith(
    expect.objectContaining({ idempotencyKey: expect.stringMatching(/^mcp-/) }))
})

test('passes an explicit idempotency key through unchanged', async () => {
  await handler({ userId: 'u1', type: 'x', data: {}, idempotencyKey: 'order_42' })
  expect(client.notifications.send).toHaveBeenCalledWith(
    expect.objectContaining({ idempotencyKey: 'order_42' }))
})

test('describes a 202 as accepted, never delivered', async () => {
  // send resolves { notificationId: 'n1', status: 'queued', channels: ['email'] }
  expect(result.content[0].text).toMatch(/accepted/i)
  expect(result.content[0].text).not.toMatch(/\bdelivered\b/i)
})

test('surfaces the duplicate flag rather than hiding it', async () => {
  // send resolves { ..., duplicate: true }
  expect(result.content[0].text).toMatch(/already|duplicate/i)
})

test('sends only the named preference rows', async () => {
  await handler({ userId: 'u1', preferences: [{ notificationType: '*', channel: 'sms', enabled: false }] })
  expect(client.preferences.set).toHaveBeenCalledWith('u1', [
    { notificationType: '*', channel: 'sms', enabled: false },
  ])
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/mcp && npx jest tools/`
Expected: FAIL.

- [ ] **Step 3: Implement both tools and wire them in**

- [ ] **Step 4: Run the whole suite**

Run: `cd packages/mcp && npx jest`
Expected: PASS, all suites. The Task 4 eight-tool test now passes against a fully populated registry.

- [ ] **Step 5: Commit**

```bash
git add packages/mcp/src/tools
git commit -m "feat(mcp): send_notification and update_user_preferences tools"
```

---

### Task 8: Docs, live validation, and project-record updates

**Files:**
- Create: `docs/mcp.md`
- Modify: `README.md`, `docs/decision-log.md`, `.claude/architecture/hld.md`, `.claude/architecture/features.md`, `.claude/CLAUDE.md`
- Modify: `packages/mcp/README.md` (create)

The project's standing rule is that `docs/` and `.claude/` are updated after any change that diverges from them. A new workspace package is such a change, so this task is not optional polish.

- [ ] **Step 1: Build and typecheck the package**

Run: `cd packages/mcp && npx tsc -p tsconfig.json --noEmit && npm run build`
Expected: no errors, `dist/` produced.

- [ ] **Step 2: Validate against the real local stack**

Bring up infra and the API (`docker compose up -d`, migrate, seed, start `apps/api`). The seed prints a usable `nfy_test_` key. Point `NOTIFYRE_BASE_URL` at `http://localhost:3001/v1` and drive the built server over stdio with a real MCP client — at minimum `initialize`, `tools/list`, then `send_notification` followed by `get_notification` on the returned id.

Record the actual observed output. If a tool description or error string reads badly against real data, fix it now — the spec says the wording is written while looking at real failures, not invented up front.

- [ ] **Step 3: Write `docs/mcp.md` for a machine reader**

Every tool with its full input and output schema, every enum value enumerated explicitly, at least one example per tool that parses, the complete error-code table including the 422 split, and the two non-obvious behaviours (derived idempotency, preferences affecting only named rows). State the exclusions and their reasons — including that API-key and project-creation routes were already removed from the SDK on 2026-08-18 when those routes became session-only, so a programmatic caller cannot reach them at all. No implied context: a reader who has never seen Notifyre can use it from this file alone.

- [ ] **Step 4: Write the README sections**

Root `README.md` gets a short MCP section linking to `docs/mcp.md`. `packages/mcp/README.md` gets the copy-pasteable Claude Desktop config block and the 60-second local quickstart, with port **3001** and the seed-key step spelled out.

- [ ] **Step 5: Update the project records**

Append a `docs/decision-log.md` entry dated 2026-10-26 covering: why an MCP server, the audience decision, the eight-tool surface and its exclusions, the error contract, the derived idempotency key, and — explicitly — the preference-merge premise that was wrong and how it was caught. That correction is the most useful thing in the entry.

Add `packages/mcp/` to `.claude/architecture/hld.md`'s monorepo layout and its own section; add an "Agent / MCP surface" table to `.claude/architecture/features.md`; add `packages/mcp/` to the structure map in `.claude/CLAUDE.md`.

- [ ] **Step 6: Run the full repo suite**

Run: `npm test` (from the repo root)
Expected: PASS across all workspaces, with the existing suites unchanged.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "docs(mcp): machine-readable tool docs, quickstart, and project records"
```
