# Notifyre MCP server — design

**Date:** 2026-10-26
**Scope:** A new workspace package, `packages/mcp` — a Model Context Protocol server exposing a deliberately narrow slice of the Notifyre API to LLM agents. Plus `docs/mcp.md` and a README section.

---

## Intent and why

Notifyre is finished software with a clean REST API and a typed Node SDK. What it does not have is a surface an AI agent can drive.

MCP (Model Context Protocol) is a JSON-RPC 2.0 standard that solves the N×M integration problem: N models × M tools becomes N+M, because a service exposes itself once and any MCP-speaking client can use it. An MCP server contains no AI. It is an adapter that answers structured requests about what it can do and then does it.

Notifyre is an unusually honest fit for this. Read the API surface as sentences an agent would want to say — "tell this user their build finished", "did that notification actually land?", "what has this user opted out of?", "how many sends failed yesterday?" — and it is already the shape of an agent tool. Notification sending is close to a canonical one: an agent doing work on someone's behalf routinely needs to tell a human about it. The hard part is built. This is a thin, honest layer over it.

There are two reasons to build it, and they should be stated separately because they pull in the same direction only by luck.

**The career reason.** PostHog's first listed requirement is "You've built things agents actually use... an API an agent can drive, an MCP server, evals, docs written for a machine. Side projects count." That line is currently unanswered. This answers it with a public repo.

**The real reason.** Building one forces design questions that do not arise when writing a REST API for humans. Tool granularity. Which endpoints must *not* become tools. Error messages that are read by a model rather than a person, and therefore have to say what to do next. Idempotency when the caller may retry blind. Documentation with no implied context. Those questions, and the answers this repo gives them, are the deliverable. Seven thin wrappers are not.

## Audience — the decision that drives everything else

Three parties, deliberately not conflated:

| Party | Role | What is written for them |
|---|---|---|
| **The author** | Validates it. Runs it, finds the rough edges. | Nothing special. A server built to be legible is already usable by its author. |
| **The agent** | *Uses* it. The actual consumer. | Tool names, input schemas, annotations, and every error string. |
| **A hiring engineer** | Judges it. Four minutes, will probably never run it. | Code, docs, the exclusion rationale, and a quickstart that converts a reader into a runner. |

The build targets the stranger. The reverse failure is mild — a legible server still works for its author — whereas the convenient version ("works on my machine with my key, happy path only, no docs") is useful to exactly one person and reads as a toy to everyone else.

Concretely, choosing the stranger is what buys the rigorous schemas, the error contract, the docs, and the local quickstart. Build it for the author and all of that drops away, leaving seven thin wrappers. The audience choice is doing real work here, not framing.

## Goals

1. A stdio MCP server that a stranger can clone, start, and drive from Claude Desktop or Claude Code in under five minutes, against either a local stack or their own deployment.
2. An error contract where every failure returns something a model can act on, not an HTTP status code. This is the showpiece.
3. A tool surface whose *exclusions* are as visible and as reasoned as its inclusions.
4. `docs/mcp.md` written for a machine reader — explicit enumerations, no implied context, examples that parse.
5. Zero hardcoded configuration. Everything from env, `.env.example` committed.

## Non-goals

- **No Streamable HTTP transport.** stdio only. Remote hosting means real auth, and that is a separate project with a separate threat model. The code should not be contorted to keep the option open, but the transport boundary should not be smeared through the tool layer either.
- **No MCP Resources and no Prompts.** Tools are the whole story here. Resources (e.g. `notifyre://templates/welcome-email`) are a plausible later addition; prompts are not relevant to this service. Shipping a token-sized resource layer to be able to say all three primitives are covered is the exact kind of padding this document exists to prevent.
- **No changes to `apps/api`, `packages/sdk`, or the database.** If the MCP server wants something the SDK does not expose, it composes existing calls or does without. A finding that genuinely warrants an API change gets written down, not built.
- **No npm publication.** A private workspace package, consistent with every other package in this repo.
- **No evals.** Mentioned in the same PostHog bullet, genuinely worth building, and a separate piece of work. Out of scope here.

## Anti-goals — what would make this a failure even if it worked

- **Eight passthroughs.** If each tool is `return sdk.x.y(args)` and nothing else, the adapter has not earned its existence. The adapter's work is concentrated rather than spread evenly — the error contract, the derived idempotency key, and the 422 policy split — and that is fine. What is not fine is a tool that adds a layer without adding a decision. Note the inverse trap, learned the hard way on the preference merge: inventing adapter logic to look substantial is worse than a passthrough, because it has to be justified with a claim, and a false claim in a repo someone is reading to judge you is the most expensive thing here.
- **Errors a model cannot act on.** `400 Bad Request` surfaced verbatim is the failure mode this project is explicitly about avoiding.
- **An agent that can mint or revoke credentials.** Non-negotiable. See Exclusions.
- **A tool that silently destroys data because its name implied otherwise.** See the preferences merge decision.
- **Docs that assume the reader already knows Notifyre.** A machine reader has no prior context and no ability to ask.
- **Breaking the existing suite.** The repo's tests pass today and stay passing.

---

## The decided design

### Transport, runtime, placement

- **`packages/mcp`**, a private workspace package, wired into `turbo.json` like its siblings.
- **TypeScript, strict**, matching `tsconfig.base.json` and the repo's existing conventions.
- **stdio transport.** The process boundary is the security boundary; no network auth needed.
- **SDK version: v2** — `@modelcontextprotocol/server` 2.4.0, implementing the 2026-07-28 spec. Verified against npm and the official repo rather than inferred from a blog post. v1 (`@modelcontextprotocol/sdk`) is the maintenance line, supported until at least late January 2027. Several GitHub mirrors still describe v2 as pre-alpha; those are stale forks and should be disregarded.
- **`zod@^4.2`**, required by the v2 SDK. `apps/dashboard` uses `zod@3.25`. npm workspaces resolve these as separate trees, so they coexist without an override. This is a note, not a problem.
- **Depends on `@notifyre/sdk`** as a workspace dependency, not re-implemented HTTP. The SDK already has retry with exponential backoff, a structured error type, and correct URL building. Reimplementing it would be a worse version of a solved problem, and would also mean the MCP server could drift from the SDK's behaviour.

### A stdio-specific constraint, stated because it is easy to get wrong

**On stdio, stdout is the protocol channel.** A stray `console.log` anywhere in the process — in the server, in the SDK, in a dependency — corrupts the JSON-RPC stream and breaks the session in a way that is confusing to debug. Every diagnostic in this package goes to **stderr**, without exception. This is worth a comment in the entry point, because the next person to add a debug line will not know it.

### Tool surface — eight tools

| Tool | Maps to | Annotations |
|---|---|---|
| `send_notification` | `POST /v1/notifications` | `readOnly: false`, `destructive: false`, `idempotent: true` |
| `get_notification` | `GET /v1/notifications/:id` | `readOnly: true` |
| `list_notifications` | `GET /v1/notifications` | `readOnly: true` |
| `get_user_preferences` | `GET /v1/preferences/:userId` | `readOnly: true` |
| `update_user_preferences` | `PUT /v1/preferences/:userId` | `readOnly: false`, `destructive: false`, `idempotent: true` |
| `list_templates` | `GET /v1/templates` | `readOnly: true` |
| `get_template` | `GET /v1/templates/:templateId` | `readOnly: true` |
| `get_analytics_overview` | `GET /v1/analytics/overview` | `readOnly: true` |

`get_template` is the eighth tool because `list_templates` returns `TemplateSummary` — `{id, name, type, createdAt, updatedAt}` — with no body. An agent that discovers a `templateId` from the list still cannot see which `{{variables}}` that template expects, and a missing variable fails at *render* time rather than validation time, which is a failure the model cannot diagnose from the error. `get_template` returns `TemplateDetail`, whose `emailHtml` / `inappBody` fields contain the variable placeholders, so the agent can populate `data` correctly before sending. Discovery without inspection is a dead end.

Narrow, specific tools rather than one `notifyre_request` tool taking an action name. A model picks correctly far more often when the schema is specific to the job, and a generic dispatcher tool also defeats annotations and per-tool error contracts.

Every tool's description and every parameter's description is written for a model: what it does, when to reach for it, what the values mean, and what to do if it fails. These descriptions are the primary interface. They get the same care as the code.

### Exclusions, and why they are part of the deliverable

**Already unreachable.** `ApiKeysResource` and `Notifyre.createProject()` were removed from the SDK on 2026-08-18 when those routes moved to session-only auth. So the API-key CRUD trio and project creation are not merely excluded by choice — a server-to-server caller cannot reach them at all. That is a stronger story than "I decided not to wrap these", and `docs/mcp.md` should tell it accurately: the SDK a programmatic caller receives is already narrower than the API, by a deliberate decision made two months before this server existed.

**Excluded by choice**, each with the reason in a comment at the exclusion site:

- **`widget.mintToken`** (`POST /v1/widget/token`). Mints a user-scoped JWT. An agent that can mint credentials for arbitrary user IDs is a credential-issuance hole wearing a notification-service costume. Excluded.
- **`templates.create` / `update` / `delete`**. Writes to project configuration, not to the agent's task. `delete` additionally returns `409 CONFLICT` when a template is in use — recoverable state an agent has no business navigating. `list_templates` is included so an agent can *discover* a `templateId` to send with; that is the legitimate need.
- **`projects.getCurrent`**. Answers "which project is this key for?" — a human debugging question, not an agent action. Belongs in the docs' troubleshooting section, not in the tool list.
- **`analytics.timeseries`**. Bucketed data for charting. A model does not chart; `get_analytics_overview` accepts `from`/`to` and answers the questions an agent actually asks. Excluded to keep the surface tight, and listed here so the omission reads as a decision rather than an oversight.
- **Everything under `/v1/auth`**. Session auth, structurally inapplicable to a server-to-server API key.

### Two places where the thin wrapper needs examining

One turned out to need adapter logic and one turned out not to. Both are recorded, because "we checked and the simple thing was correct" is a finding, and a document that only lists the places complexity won is a document that has been tidied.

Where adapter logic does survive, it gets a comment at the call site explaining why, since it looks like unnecessary complexity to a reader who does not know the underlying semantics.

**1. `update_user_preferences` passes rules straight through — and the reason it is safe to do so is worth documenting.**

An earlier draft of this document asserted that `PUT /v1/preferences/:userId` was a whole-list replace, and specified a read-merge-write adapter to protect against a model treating it as a patch and silently wiping a user's other preferences. **That premise was wrong**, and the correction is recorded here rather than quietly dropped, because the verification is the useful part.

`PreferencesService.upsertMany()` runs one `prisma.userPreference.upsert()` per submitted row inside a single transaction, keyed on `(projectId, userId, notificationType, channel)`. It never deletes unlisted rows. `docs/api-contract.md` says "Upserts (creates or updates)" and the response is `{userId, updated: <count submitted>}`. The API is already a patch. A single-rule write is already safe.

So the tool accepts only the rules to change and passes them through. No read-then-write, no atomicity risk, no merge logic. Building the merge anyway would have shipped defensive code justified by a claim contradicted by a file in the same repo — the worst possible outcome for an audience that reads the code.

What survives from the original concern is the *naming*, which still matters: the tool is `update_user_preferences` and its description states explicitly that it affects only the `(notificationType, channel)` rows named in the call and leaves all others untouched. A model should not have to infer that.

There is no tool for *deleting* a preference rule. Setting `enabled: false` is the meaningful operation; removing a row is housekeeping, and conflating the two in one tool is how a model deletes something while trying to disable it.

**2. `send_notification` derives `idempotencyKey` when omitted.**

The API requires `idempotencyKey` on every send; a duplicate key returns the original notification with `duplicate: true` rather than erroring. That is exactly the right behaviour for an agent, which may retry a call whose response it never saw.

But requiring the model to supply the key makes retry safety depend on the model inventing a *stable* string, which it will not reliably do — a fresh random key on retry produces a duplicate notification to a real human.

So: `idempotencyKey` is **optional** in the tool schema. When omitted, the server derives it deterministically from the semantic content of the request (user, type, template, channels, data, and `scheduledAt`). An identical retry therefore collides with the original and dedups; a genuinely different send does not. The parameter stays exposed so a caller with a real business key (an order ID, say) can pass it, and the description tells the model when to.

The derivation must be stable across processes and across key ordering within `data` — a naive `JSON.stringify` is not, since key order follows insertion order. Canonicalise before hashing.

Consequence worth stating: a deliberate resend of a truly identical notification will dedup rather than send twice. That is the correct default for an agent, and the escape hatch is to pass an explicit key. Both facts belong in the tool description, where the model will read them.

### The error contract

This is the most distinctive thing in the repo and should be built first, not last.

When a REST call fails, a human reads the error and decides what to do. When a tool call fails, **the model reads it and decides what to do next**. `400 Bad Request` is useless to both, but uselessness to a model compounds — it will retry the same call, or invent a parameter, or give up and tell the user something false.

The material is already there: `NotifyreApiError` carries `status`, `code`, `message`, and a `details[]` array of `{field, message}`. The adapter's job is to turn that structure into an instruction.

Every failure returns a tool result marked as an error whose text states, in this order: **what happened, why, and what to do next.** The mapping, by `code`:

| Code | Status | What the model is told |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Which fields failed and why, from `details[]`, named as the *tool's* parameters rather than the API's where they differ. Then: fix those and call again. |
| `UNAUTHORIZED` | 401 | The server's API key is missing, invalid, or revoked. This is a configuration problem the agent cannot fix — stop and tell the user to check `NOTIFYRE_API_KEY`. Explicitly: do not retry. |
| `FORBIDDEN` | 403 | The key is valid but lacks access to this resource. Not retryable. |
| `NOT_FOUND` | 404 | The resource does not exist *or belongs to another project* — both, because the API deliberately does not distinguish them and a model told only "not found" will waste turns re-checking a correct ID. For a notification, suggest `list_notifications`. |
| `CONFLICT` | 409 | The specific conflict, surfaced with the server's own message. |
| `UNPROCESSABLE` | 422 | **Two distinct cases needing opposite instructions — see below.** |
| `RATE_LIMITED` | 429 | 100 requests/minute per project is exhausted. The SDK has already retried with backoff, so this is a real limit, not a blip — wait before retrying, and say roughly how long. |
| `INTERNAL_ERROR` | 5xx | Server-side, already retried three times by the SDK. Not the agent's fault and not fixable by changing parameters. Report and stop. |
| `UNKNOWN_ERROR` | any / 0 | The SDK's fallback when an error body does not parse, or when the retry loop is exhausted. Treat as terminal-but-uncertain: report the status, state that the outcome is unknown, and apply the same send-specific caveat as the network row below. |
| network / timeout | — | The API is unreachable. If the call was a send, say explicitly that it **may or may not have been delivered**, and that retrying is safe because the idempotency key will dedup. |

That last row is the one most implementations get wrong, and it is the reason the idempotency decision above matters.

**The 422 split.** `docs/api-contract.md` defines `422 UNPROCESSABLE` as "logically invalid (e.g. template not found, no channels enabled)". Those two cases are the most likely real failures on the send path and they want *opposite* instructions:

- **Template not found** — recoverable. Tell the model the `templateId` does not exist in this project, and to call `list_templates` to find a valid one. Retry after fixing.
- **No channels enabled** — *not* recoverable, and the critical case. This means the user has opted out of every channel this notification could use. The message must tell the model to stop and report, and must state explicitly that it should **not** call `update_user_preferences` to turn a channel back on. An agent that reads "no channels enabled" and helpfully re-enables one has defeated the product's entire preference system on a user's behalf. This is the single most important error string in the server, and the one place the error contract is enforcing product policy rather than just relaying it.

The mapper must therefore distinguish the two, which means matching on the server's message rather than on the code alone. If that proves unreliable, the fallback is a message that covers both and still carries the do-not-override instruction — never one that silently assumes the recoverable case.

Two rules hold throughout: an error never leaks the API key, a stack trace, or an internal identifier; and the distinction between *retryable* and *terminal* is stated explicitly in every message rather than left for the model to infer.

### Success results

Every tool declares an `outputSchema` and returns `structuredContent` alongside a short human-readable text summary. SDK v2 supports this, and typed outputs mean a client can validate what came back, `docs/mcp.md` can enumerate result shapes as precisely as input shapes, and the test asserting "every tool exposes a valid schema" has both halves to check. Applied uniformly across all eight tools — a mix would be the worst option.

### `send_notification`: accepted is not delivered

`POST /v1/notifications` returns `202` with `status: "queued"`. Actual delivery happens later in the BullMQ worker, and a channel routed to digest can legitimately sit at `queued` for a full digest interval (`DIGEST_INTERVAL_SECONDS`, default 300) with nothing wrong. A model that reads a successful tool result and tells the user "delivered" is reporting something false.

So the tool description, and the text summary of a successful result, say **accepted for delivery** — never "sent" or "delivered" — and name the returned status explicitly.

On confirmation: the description tells the model that `get_notification` returns the delivery timeline, that it should be called **at most once, after a delay, and only when the user actually asked for confirmation**, and that `queued` is not an error. It explicitly does not instruct polling. A model that polls `get_notification` in a loop will exhaust the 100/min per-project rate limit — and a tight retry loop against a metered dependency is precisely the failure mode this project already has a production outage write-up about (`docs/decision-log.md`, 2026-09-18). The one place this server could reproduce that pattern is a tool description, so the tool description is where it gets prevented.

### Configuration

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NOTIFYRE_API_KEY` | Yes | — | `nfy_live_` or `nfy_test_`. Validated at startup. Never logged. |
| `NOTIFYRE_BASE_URL` | **Yes** | **none** | e.g. `http://localhost:3001/v1` for the local stack. Must be set explicitly. |

**`NOTIFYRE_BASE_URL` is deliberately required with no default**, overriding the SDK's own `DEFAULT_BASE_URL` of `https://api.notifyre.dev/v1`. That host does not exist — `docs/deployment.md` records that production runs at `https://notifyre-api.onrender.com` with no custom domain. Inheriting the SDK default would mean a stranger's very first tool call hits a DNS failure, which the error contract would faithfully report as "the API is unreachable, retrying is safe": a perfectly-worded message about a completely wrong cause. Failing at startup with "set `NOTIFYRE_BASE_URL`" is better than a correct error about a fictional outage.

It is also not defaulted to the author's Render deployment: a stranger who clones this repo should not be silently pointed at someone else's production project.

Note for the builder: the local API binds **3001** (`PORT ?? API_PORT ?? 3001` in `apps/api/src/main.ts`), not 3000. 3000 is the dashboard's port and the CORS default, which makes this an easy and confusing mistake — `.env.example` and the quickstart must both say 3001.

Missing or malformed configuration fails at startup with a message naming the variable and how to set it — not on the first tool call, where the failure surfaces to a model as a mysterious tool error. `.env.example` is committed, with the Render URL present as a commented alternative.

### Documentation

**`docs/mcp.md`**, written for a machine reader. Every tool enumerated with its full parameter schema, every enum value listed explicitly rather than described, at least one parsing example per tool, the complete error-code table, and the two non-obvious behaviours (preference merge, derived idempotency) stated plainly. No implied context: a reader arriving with no knowledge of Notifyre can use the API from this file alone.

**README section** with the Claude Desktop config block, copy-pasteable, and the local quickstart: `docker compose up -d`, migrate, seed, start the API, point the server at localhost. The repo already ships `docker-compose.yml`, so a stranger can exercise this without an account — which is what converts a reader into a runner, and which almost no portfolio repo does.

A short architecture note explaining what MCP is and why this server exists belongs in `docs/mcp.md` rather than the README, aimed at a reviewer who has heard of MCP but not built one.

### Testing

Unit tests, colocated, following the SDK's existing jest setup. Priorities in order:

1. **The error mapper.** Every code in the table above maps to a message that states the right retryability. This is the core claim of the project and needs the most coverage. Include a specific test that the "no channels enabled" 422 carries the do-not-override instruction, since that string is enforcing product policy.
2. **The idempotency key derivation.** Stable across key ordering and across processes; different for semantically different requests.
3. **Tool registration.** Every tool exposes a valid input *and* output schema, and the excluded surface is genuinely absent — assert that no tool named for API keys, project creation, widget tokens, or template mutation is registered. That test is what keeps the exclusion decision from eroding later.

Beyond unit tests, the server is validated end to end by the author against the local stack, driven by a real MCP client. Local infrastructure (Postgres on 5433, Redis on 6379) is confirmed healthy as of this writing.

---

## Left to the builder

- Internal file layout within `packages/mcp/src`. One file per tool with a shared registration index is the obvious shape, but the builder may find better.
- The exact text of each error message, within the constraints of the table above. The structure is specified; the wording is craft and should be written while looking at real failures, not invented up front.
- The canonicalisation algorithm for the idempotency hash, provided it is stable across processes and insensitive to object key ordering.
- Whether `list_notifications` exposes cursor pagination to the model or caps results with a note. Either is defensible; the builder should pick based on which produces a more usable tool description, and say which and why.
- Test framework details, following whatever `packages/sdk` already does.

## Decisions made by the author of this document, not by the project owner

Flagged so they can be overridden on reading:

- Eight tools, with `analytics.timeseries` excluded and `get_template` added.
- v2 SDK rather than v1.
- Resources and prompts out of scope entirely.
- No tool for deleting a preference rule.
- Error messages state retryability explicitly, rather than relying on a structured machine-readable field. The reasoning is that the model reads prose, and a second channel that can disagree with the prose is a liability.
- `NOTIFYRE_BASE_URL` required with no default, rather than inheriting the SDK's.
- Typed `outputSchema` + `structuredContent` on every tool.
- `send_notification` does not instruct polling; confirmation via `get_notification` is at most once, on request.
- No second piece of adapter logic invented to replace the preference merge once its premise proved false. With the error contract, the derived idempotency key, and the 422 policy split, the adapter does enough real work; adding complexity to hit a count would be the same mistake in a new place.

## Correction log

- **2026-10-26** — the preference merge described in the first draft was removed after `apps/api/src/modules/preferences/preferences.service.ts` was read directly and found to upsert only submitted rows. The original claim was taken from a plausible reading of the API contract's "upserts" wording and not verified against the implementation. Four further corrections came from the same review: the missing `422` mapping, `NOTIFYRE_BASE_URL` defaulting to a host that does not exist, port 3000 vs 3001, and the `list_templates`/`get_template` discovery gap.
- **2026-10-27** — implementation-time corrections, each found by reading the code the spec made a claim about (detail and evidence in `docs/decision-log.md`'s 2026-10-27 entry; this spec's body above is left as written):
  - *422 "no channels enabled" never fires.* Preference resolution is asynchronous (in the worker, after a 202), so an opted-out recipient yields a notification that ends `failed` with an empty timeline, not a 422. The do-not-re-enable policy moved primarily into `get_notification`; the 422 split stays as a defensive fallback.
  - *The `channels` override bypasses preferences entirely*, so `send_notification` does not expose `channels` (the spec's derivation list still mentions it; it is always absent from the tool).
  - *A missing template variable does not "fail at render time"* — it renders silently as empty text. `get_template` returns an explicit `variables` list and both it and `send_notification` say so.
  - *A pure content hash is not a safe idempotency key*: the API's dedup cache lasts 24h but the DB unique constraint is permanent and uncaught, so identical content on a later day would 500 forever. The derived key now includes the current UTC date. The API defect itself is recorded, not fixed.
  - *`queued` is not always transient*: a notification fully deferred to a digest stays `queued` permanently, so no tool text says "check again shortly".
  - *Email needs `data.email`*, which the spec never mentioned; `send_notification`'s description now does.
  - *`list_notifications` has no `from`/`to`* — not exposed by the SDK, and (found during live validation) not implemented by the API either despite `api-contract.md`. Live validation also found the `status` filter matches nothing (case mismatch in the API).
- **2026-10-27** — final whole-branch review:
  - *`update_user_preferences` is destructive.* The tool table above gives it `destructive: false`, which MCP defines as "only additive updates"; an upsert overwrites a rule the end user already recorded. It now declares `destructiveHint: true` (still `idempotentHint: true`).
  - *Inputs are strict.* The spec did not say what happens to unlisted arguments; the first build silently stripped them while `docs/mcp.md` claimed they were not accepted. Every tool's input schema is now a strict object (`additionalProperties: false`), so an extra field — e.g. `channels` on `send_notification` — is rejected before any API call with an `isError` result naming it.
