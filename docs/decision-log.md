# Decision Log

A chronological record of *why* Notifyre's implementation diverged from what the Phase 0 docs
(`prd.md`, `system-design.md`, `db-schema.md`, `api-contract.md`) originally planned — and, where
relevant, why it didn't.

**This is not where current-state truth lives.** For "what does the system actually do right now,"
read `system-design.md` / `api-contract.md` / `db-schema.md` / `hld.md` / `features.md` — each has
been annotated in place with ⚠️ notes wherever reality differs from the original plan. This log is
the narrative *why* behind those annotations: the reasoning, the alternative considered, the date it
happened. Cross-referenced from here; not duplicated.

**Maintenance rule:** append new entries as decisions happen. Never edit old entries except to fix a
factual error in what was recorded — this is a log, not a living doc. Newest at the bottom, oldest at
the top, so it reads as a story front-to-back.

---

## 2026-05-25 — Phase 0 written

`prd.md`, `competitive-analysis.md`, `system-design.md`, `db-schema.md`, `api-contract.md` written
before any code. Baseline everything below is measured against.

---

## 2026-05-28 — Framework: Fastify → NestJS

Before implementation started, the backend framework choice was reversed from an earlier Fastify
plan to NestJS (commit `ccdd628`). Predates this log's author's involvement in the project, but
recorded here since it's the first real pivot and the pattern — decide, then update docs to match —
repeats throughout.

---

## 2026-05-28 to 2026-06-07 — Initial Phase 1 build

Monorepo scaffolding (Turborepo, Docker, Prisma schema, shared types), then NestJS bootstrap, auth +
rate-limit guards, the notifications send endpoint, routing service, delivery logging, providers,
the notification worker, and the WebSocket gateway — built in that order, closely matching the
original plan. No major drift yet; the scaffold was never actually run end-to-end at this point.

---

## 2026-07-26 — The scaffold had never actually booted

Picking the project back up after a gap, the very first `npm install && npm run dev` failed outright
— eight separate boot blockers, none of them "the plan changed," all of them "this was never
verified to run":
- `CacheModule` configured with `store: 'redis'` (a bare string) — invalid for the installed
  cache-manager version; fixed by moving to Keyv + `@keyv/redis` (and bumping cache-manager 5→7 to
  match `@nestjs/cache-manager`'s actual peer requirement).
- A stale `keyv@4` hoisted from eslint's `flat-cache` was shadowing the `keyv@5` the cache module
  needs — fixed with a root-level `overrides` pin.
- No `packageManager` field — Turborepo refused to run at all.
- `packages/types` / `packages/database` shipped raw `.ts` as their `package.json` `"main"` — fine
  for the compiler, unusable by plain Node at runtime. Added a real `tsc` build step to each.
- Two genuine TypeScript errors (a Prisma `Json` type mismatch, a `Map` inferred to the wrong type).
- No seed script and no Projects/API-key endpoints existed — `npm run db:seed` added as an interim
  way to get a usable API key.
- Local port conflicts: a native (non-Docker) Postgres already on 5432, and later an unrelated
  project's Vite dev server spilling onto 3001 — both resolved by moving *this* project's services
  to different ports, not touching the other processes.

None of this was "the plan changed" — it was "the plan was never actually executed end-to-end
before now." Fully documented in `system-design.md` §9 (tech stack table) and `README.md`.

---

## 2026-07-27 — First docs reconciliation pass + two real drifts

Added `README.md` (didn't exist — no run instructions lived anywhere in the repo), and annotated
`system-design.md`/`api-contract.md`/`db-schema.md` in place with the actual current behavior
wherever it diverged from the original design (RateLimitGuard not wired, no per-user rate limiting,
no `schedule`/`frequency` preference fields, no `DEAD_LETTER` status, real BullMQ backoff timing,
`NODE_ROLE` not branching anything, `db-schema.md`'s embedded schema copy resynced with real
`schema.prisma` — it had drifted, missing `onDelete: Cascade` on five relations).

Two decisions made the same session:
- **Duplicate `idempotencyKey` sends → `202`, not the documented `409`.** Decided as the permanent,
  correct contract, not just observed drift: replaying an idempotent request isn't a conflict, the
  client gets back exactly what it already has. Most idempotent APIs (Stripe included) do the same.
- **`mark_read` now actually persists.** The gateway code had a comment claiming read-state was
  "handled via HTTP API for durability" — that HTTP endpoint never existed, so `mark_read` was a
  pure no-op beyond echoing an ack. Added `Notification.readAt` (new migration) and had the
  WebSocket handler persist it directly, scoped to the connected socket's own `userId`/`projectId`
  (an `updateMany`, not `update` — a mismatched id silently no-ops instead of leaking or throwing).

Also found and fixed a genuine bug while smoke-testing: the fresh-send and duplicate-send responses
used different field names and status casing for the same conceptual data (`id` vs `notificationId`,
`channelsResolved` vs `channels`, raw uppercase DB enum vs a hand-picked lowercase literal). Not a
planned-vs-actual drift — just an inconsistency from the two code paths being written at different
times. Normalized both to one shape.

---

## 2026-07-28 — Phase 1 built out, and the biggest architectural fork of the project

The single largest implementation session. In order:

**Dashboard stack — Next.js (planned) → Vite + React + React Router (actual), confirmed permanent.**
The dashboard had already been scaffolded with Vite before this session (nobody had reconciled the
docs against it), but this is where it got confirmed as the real, permanent decision rather than an
oversight to fix. `CLAUDE.md`, `hld.md`, `system-design.md`, and `.claude/guidelines/coding.md`'s
React section were all updated to match — the latter's Server-Components/Route-Handlers guidance
was actively wrong for a client-rendered SPA, not just incomplete.

**Projects/API-key auth — dashboard session auth (planned) → public self-service API-key auth
(actual), a deliberate deviation, not a shortcut.** `api-contract.md` documented these routes as
requiring session auth (Better Auth, login pages) — but that's genuinely Phase 2 work, and there was
no dashboard to log into yet. Rather than fake session auth prematurely or leave Projects/API-keys
unbuilt, `POST /v1/projects` was built as an open, public endpoint (like signing up for Resend or
Postmark) that returns a project + working key in one call; managing that project's keys afterward
requires presenting a valid key for that same project, not a session. This means the dashboard, when
it's eventually built, calls the same public API rather than needing a separate bootstrap path.

**Toolchain drifts reconciled as permanent, not reverted:** pnpm (planned) → npm (actual, already
committed with a lockfile — reverting would be pure churn for no benefit); Vitest (planned) → Jest
(actual, matches what `nest new` scaffolds by default).

**HTML sanitization — a new security implementation, not a drift.** `security/guidelines.md` always
required allowlist sanitization of template output; this was the session it actually got built:
`template.renderer.ts` HTML-escapes every substituted `{{variable}}` value (protects against
injection via attacker-controlled `data`), and `email.provider.ts` additionally runs the final
rendered HTML through `sanitize-html` with an allowlist before sending (defense in depth for the
template author's own markup). `inapp.provider.ts` also picked up a scheme check rejecting
`javascript:`/`data:` action URLs.

**Everything else built this session:** Templates CRUD, Preferences CRUD (with the necessary but
previously-missed detail that writes must invalidate `RoutingService`'s 5-minute preference cache,
or a just-changed preference wouldn't take effect for up to 5 minutes), the widget token endpoint,
`RateLimitGuard` finally wired to the notifications route (it had existed, unused, since May), 69
unit tests + a real e2e suite (replacing Nest CLI's stale default boilerplate, which checked for a
`GET /` route that didn't exist and would have failed if anyone ever ran it), and CI
(`.github/workflows/ci.yml`) — the first time automated tests ran anywhere but a developer's laptop.

Fixing the *first* real `npm run lint` pass (never run in CI before) also surfaced that
`notification.worker.ts` — written back in June, untouched since — already had unused-import and
unsafe-`any` errors. Not new drift, just never-checked debt from before this log existed.

---

## 2026-08-02 — Analytics: async write-path (planned) → direct read-time aggregation (actual)

`system-design.md` designed `analytics.queue` as an async write-path optimization (batch-insert
delivery events into a separate `analytics` table every 30s, explicitly flagged "nice to have").
What actually got built for `GET /v1/analytics/overview` and `/timeseries` is simpler: both read
straight from `delivery_logs` at query time (a Prisma `groupBy` for overview, `$queryRaw` +
`date_trunc` for the timeseries buckets) — no queue, no separate table. The documented queue remains
a valid *future* optimization if read-time aggregation ever becomes a bottleneck, not a prerequisite
for what's live today. This closed out Phase 1 — every endpoint in `api-contract.md` is now built
and tested.

---

## 2026-08-02 to 2026-08-03 — Full documentation audit, including the agent prompts themselves

With Phase 1 complete, did a full sweep of every doc in the repo (not just the ones already
reconciled) against actual file paths. `hld.md` and `features.md` had drifted significantly since
neither had been touched since Phase 0 — both assumed a flat `apps/api/src/services/` and
`apps/api/src/lib/` structure that was never real; actual services live under `modules/<domain>/`,
there's no `lib/` folder (hashing and errors live inline / under `common/`), and `queues/` +
`modules/auth/` exist as empty, unused leftover scaffolding. Also found: `modules/widget/` (built
2026-07-28) had no entry anywhere in either doc.

Two of the files audited — `.claude/agents/coder.md` and `.claude/agents/reviewer.md` — are literal
prompt templates for future coding/reviewing agents, which makes their accuracy higher-stakes than a
reference doc: wrong content there doesn't just mislead a reader, it actively causes a future agent
to write wrong code. Both referenced the same stale Next.js/`lib/crypto.ts`/`lib/logger.ts` paths,
plus one instance of `*.test.ts` where Jest's configured `testRegex` only ever picks up `*.spec.ts`
— a future agent following that instruction literally would have written tests that silently never
ran.

**Import style — `@/` alias (planned) → relative imports (actual), reconciled as permanent.**
`coding.md` had always said imports should use an absolute `@/` alias; every file in the codebase
(60+, zero exceptions) uses relative imports instead, matching NestJS CLI's default convention. The
alias is even configured in `tsconfig.json` but has never once been invoked. Rather than treat 60
consistent files as a violation to fix, the guideline was updated to match reality — reconciling the
doc, not the code, following the same logic as the pnpm/Vitest decisions above.

---

## 2026-08-15 — Phase 2 begins: Node.js SDK built, and a real bug found by using it for real

Started Phase 2 (Product Surfaces) with `packages/sdk` first — most contained of the three
surfaces (dashboard, widget, SDK), and the fastest way to exercise every already-built-and-tested
endpoint from a real consumer's perspective rather than Postman. Built as grouped resource classes
(`client.notifications.send()`, `client.templates.create()`, etc.) matching the API's own module
layout, a shared `HttpClient` with exponential-backoff retry on network errors/429/5xx (never on
4xx — those aren't transient), and `Notifyre.createProject()` as a static method, since it's the one
call that needs no API key yet.

**Two forks decided going into Phase 2, both by the project owner's call, not a default:**
- **Dashboard auth**: API-key-based (paste a key, or call the public `POST /v1/projects`), not real
  session auth — same reasoning as the Projects/API-keys decision on 2026-07-28. No phase is
  currently assigned to building real session auth; it's an open item, not a scheduled one. Nothing
  about this locks in future rework — every other dashboard screen calls the REST API with a bearer
  token regardless of where that token came from, so swapping the connect screen for real login
  later doesn't touch anything downstream.
- **Widget WebSocket client**: bundle the official `socket.io-client` rather than hand-roll the
  Engine.IO/Socket.io wire protocol. Reliability over bundle size was the reasoning — the
  expectation going in was that `socket.io-client` alone would blow past `coding.md`'s 15KB gzipped
  target. That expectation was wrong: the actual built bundle (esbuild, minified, tree-shaken) came
  in at **14.8KB gzipped** — under the target, no revision needed. Worth a correction here since the
  original version of this entry stated the opposite as fact before the widget was actually built
  and measured.

**The bug, found by building a real SDK against the real API rather than only checking status
codes:** every validation failure (missing/invalid field, unknown property, bad enum value — a 400
from NestJS's `ValidationPipe`) used Nest's own default error body (`{ statusCode, message:
string[], error }`), completely different from the `{ error: { code, message } }` envelope every
other error in this API uses, and not what `api-contract.md` had documented since Phase 0 (which
specified `{ error: { code: "VALIDATION_ERROR", message, details: [{field, message}] } }`). It went
unnoticed through the entire Phase 1 test suite and manual Postman pass because every 400 test only
ever asserted `.expect(400)`, never the response body shape.

Fixed at the source, not papered over in the SDK: `apps/api/src/common/validation-error-formatter.ts`
flattens class-validator's `ValidationError` tree (recursing into nested DTOs and array items) into
the documented `{field, message}[]` shape, and a custom `exceptionFactory` in
`common/global-validation-pipe.ts` — now shared by both `main.ts` and the e2e test, so they can't
drift apart again — wraps it in the standard envelope. The SDK's `NotifyreApiError` also grew an
optional `details` field so consumers can see exactly which field failed, not just a generic
message.

---

## 2026-08-15 — Dashboard foundation + first two screens, and API-key auth confirmed as delivered

Continued Phase 2 with `apps/dashboard`'s foundation: routing (`App.tsx` — `/connect` public,
everything else behind a `ProtectedRoute` + shared `Layout`), the axios `api-client` (bearer token
attached from `localStorage` via a request interceptor; a 401 anywhere clears it and redirects to
`/connect` via a response interceptor), and `AuthProvider`/`useAuth()` wrapping it in React context.
Then two full screens: Notifications (list with a `userId` filter + color-coded status badges,
detail page with the delivery timeline) and Analytics (four stat cards + a Recharts stacked
`AreaChart` for delivered-vs-failed over time), both via TanStack Query hooks calling `apps/api`
directly — matching `coding.md`'s React section (already updated on 2026-07-28) and confirming there
was never a BFF/Route-Handler layer to build in a static Vite output.

**API-key auth for the dashboard, as actually built, not just planned:** the 2026-08-15 SDK entry
above recorded the *decision* to use API-key auth over real session auth; this session is where it
was actually implemented. `/connect` offers two tabs — create a new project (calls the public `POST
/v1/projects`, same as the SDK's `Notifyre.createProject()`) or paste an existing key — and either
path stores `{apiKey, projectId, projectName}` in `localStorage` under `notifyre.auth`. Confirms the
prediction from that entry: every downstream screen just calls the REST API with a bearer token
regardless of where it came from, so nothing here would need to change if real login is added later.

**Verified with a real browser, not just `npm run build`:** no `chromium-cli` and no project skill
for driving this app existed yet, so verification used a hand-rolled Playwright driver (`chromium`
launched directly, `--no-sandbox`) against both `apps/api` (3001) and a real `npm run dev` dashboard
(3000), with Postgres/Redis already up via `docker compose`. Full flow — connect, create a project,
send a real notification for it via `fetch`, confirm it renders in the list, open its detail page,
open analytics — passed with zero console errors, each step screenshotted and visually inspected
(not just "the script didn't throw").

That pass also surfaced one bug — in the verification script, not the app: `connect-page.tsx` has
both a mode-toggle tab and a form-submit button with the identical visible text "Create project",
and the driver's `button:has-text("Create project")` selector matched the tab instead of the submit
button, so the click never fired a request. Root-caused with a second, more verbose debug script
(logging every response/requestfailed event) that showed zero network activity after the click.
Fixed by scoping the selector to `button[type="submit"]:has-text("Create project")` — worth recording
because it's exactly the kind of failure that looks like an app bug (nothing happens on submit) but
isn't; the real submit flow was confirmed correct once the selector was fixed.

No automated test suite exists yet for `apps/dashboard` (no `test` script in `package.json`) —
Vitest would be the natural fit given Vite, but that hasn't been decided or scheduled.

---

## 2026-08-15 — Dashboard: Template editor built (Notifications/Analytics/Templates now cover
the "read + configure" split for the dashboard's first three screens)

Of the three dashboard screens still missing after the previous entry (template editor, preferences
UI, project/API-key settings), template editor was built first: its backend (CRUD + `{{variable}}`
substitution + HTML sanitization at render time) was already complete from Phase 1, so — like
Notifications/Analytics before it — this was mostly UI wiring against an existing, tested API. No
explicit prioritization was recorded for *why* Notifications/Analytics shipped before Templates in
the prior session; it was a time-boundary, not a scoping decision. This time, Templates was chosen
over Preferences UI and Settings deliberately: it best demonstrates the product's templating story
(dynamic content, variable substitution) rather than just displaying or configuring data.

**First real use of `react-hook-form` + `zod`, per `coding.md`'s (previously unfollowed) guidance.**
`connect-page.tsx` uses plain `useState` per field — fine for its two simple forms, but `coding.md`
has always specified React Hook Form + a Zod resolver for dashboard forms, and both packages have
sat in `package.json` unused since the dashboard was scaffolded. The template form (nine fields
across two content types, plus the maxlengths already enforced server-side in
`create-template.dto.ts`) was complex enough to justify actually adopting the documented pattern
rather than extending the `useState` approach further. This isn't a drift to reconcile — it's the
guideline being followed for the first time, not contradicted.

**Live variable preview, mirroring the server's own rendering logic.** `template-variables.ts`
extracts every `{{name}}` token across all six content fields and lets the user type a sample value
per variable; the preview then substitutes those values live. The HTML-body preview specifically
mirrors `apps/api/src/providers/template.renderer.ts`: every substituted value is HTML-escaped, the
surrounding markup is left alone. It's also rendered inside a sandboxed (`sandbox=""`) `<iframe
srcDoc={...}>` — no scripts, forms, or same-origin access — so arbitrary user-authored template HTML
can be safely previewed without ever needing `dangerouslySetInnerHTML`, as a second layer of defense
independent of the escaping.

**One deliberate non-validation, caught before it became a bug:** the API contract's own example
sets `inapp.actionUrl` to `"{{trackingUrl}}"` — a template variable, not a literal URL. A first draft
considered client-side URL-format validation on that field (`inapp.provider.ts` already rejects
non-http(s) schemes server-side at send time); it was dropped before being built, since it would
have rejected the documented, expected case. The backend's own DTO doesn't validate URL format on
this field either, for the same reason — variables aren't resolved until send time.

Verified live via Playwright against a real `apps/api`: create a template (with live per-variable
preview substitution) → confirm it appears in the list → open it for edit and confirm every field
prefilled from a real `GET /v1/templates/:id` (not just the just-created in-memory state) → change
the name and save → confirm the change reflected in the list → delete → confirm the list returns to
its empty state. Zero console errors across the whole run.

---

## 2026-08-15 — Dashboard: Preferences UI built (three of four planned screens now complete)

Last of the dashboard screens tackled deliberately in order (Templates, then Preferences, then
Settings) rather than left for whichever came up next. Preferences behaves differently from every
other dashboard screen so far: a preference set belongs to one opaque end-user (`userId`), not to
the project as a whole, so there's no meaningful "list everything" view the way Notifications or
Templates have. The UI reflects that directly — an explicit `userId` lookup (submit-to-load, not a
live filter like Notifications' `userId` box) gates everything else on the page; nothing renders
until a lookup has actually been submitted.

**Local edit state, explicit save — not autosave-per-toggle.** The loaded preference list is copied
into local component state (`rows`) and edited there (add row, edit `notificationType`/`channel`,
toggle `enabled`, remove row) before a single "Save changes" button `PUT`s the entire array in one
call — matching `preferences.service.ts`'s `upsertMany` contract, which already expects and handles
a full list rather than one-row-at-a-time patches. Rows with a blank `notificationType` are filtered
out client-side before the request, so an in-progress "Add rule" row never reaches the server as
invalid input.

**Round-trip verified deliberately, not just "save returned 200."** Since `PUT /v1/preferences/:userId`
only returns `{userId, updated}` — not the saved list — proving the save actually persisted required
more than checking the response: the Playwright pass reloads the page (fresh React state) and issues
a completely new `GET` for the same `userId`, confirming the rule that was just added is still there.
This is the same category of check as the templates edit-prefill verification: trusting a mutation's
own success response isn't enough when the goal is confirming server-side persistence.

Verified live: load a brand-new `userId` (empty state, "No rules yet") → add a rule (type, channel,
enabled toggle) → save → confirm the "Saved." confirmation → full page reload → look up the same
`userId` again → confirm the rule round-tripped through the real API. Zero console errors.

Remaining dashboard scope, per the 2026-08-15 SDK-entry sequencing: only the project/API-key
settings screen is left unbuilt.

---

## 2026-08-15 — Dashboard: Settings screen built, plus a small necessary API addition — all four
planned dashboard screens now complete

Last of the four dashboard screens. Building it surfaced a real gap that had nothing to do with the
UI: `GET /v1/projects/:projectId/api-keys` requires a `projectId` in the URL, but the dashboard only
captures one client-side when a user connects via "create a new project" (`POST /v1/projects`'s
response includes it). The "paste an existing API key" connect path — always fully supported by the
API itself, since `ApiKeyGuard` resolves a project from any valid key — never had anywhere to get a
`projectId` from client-side. This wasn't a design decision to revisit; the original Phase 0 API
contract simply never anticipated the dashboard needing to ask "which project is this key for?" as
its own question, because it assumed session auth (see the 2026-07-28 entry).

**Fix: a new, small, genuinely justified backend addition, not a workaround.** Added
`GET /v1/projects/me` (`apps/api/src/modules/projects/`) — behind the same `ApiKeyGuard` as every
other authenticated route, returning `{id, name, mode}` from the `Project` the guard already
resolves and attaches to the request. No new DB query, no new auth path, just exposing data that
was already being computed on every authenticated request but never returned. Added a service unit
test, documented it in `api-contract.md`, and added `client.projects.getCurrent()` to the SDK (new
`ProjectsResource`, one more test) — the SDK's stated goal is full coverage of every documented
endpoint, so a new endpoint without SDK coverage would have been a fresh doc/reality gap on day one.

**Dashboard: resolve, don't require.** `hooks/use-current-project.ts` only queries `/projects/me`
when `auth.projectId` is missing; `settings-page.tsx` calls it conditionally and, on success, calls
`connect()` again to persist the resolved `projectId`/`projectName` back into `localStorage` — so
this only happens once per browser, not on every Settings visit. Nothing about the "create project"
path changed; it already had everything it needed.

**Revoked keys stay visible, matching the API's actual behavior.** `listApiKeys` returns every key
for a project, revoked or not (`revokedAt` is set, never deleted — per `security/guidelines.md`'s
"rotate by creating new + invalidating old, never modifying in place"). The table reflects that
directly: a revoked row gets a muted "Revoked" badge and loses its "Revoke" button, rather than
disappearing — showing the true state instead of a filtered, prettier-looking lie.

**Verified live across two separate browser contexts** — this was the point of using two, not one:
context A connected via "create project" (which already has a `projectId`) and exercised Settings
directly — saw its `Default Key`, created a second key, confirmed the one-time reveal showed a real
`nfy_test_...` value, dismissed it, then revoked that second key and confirmed it stayed in the
table with a "Revoked" badge rather than vanishing. Context B — a fresh browser context with empty
`localStorage` — connected via "paste an existing key" using context A's still-active `Default Key`,
confirmed no `projectId` was stored yet, then visited Settings and confirmed it self-healed the
`projectId` via `GET /v1/projects/me` and rendered the exact same two keys context A had, proving it
resolved the same real project rather than something merely plausible. Zero console errors in
either context.

All four dashboard screens planned for Phase 2 (Notifications, Analytics, Templates, Preferences,
Settings — five, by final count, since Notifications split into list+detail) are now built and
verified. Remaining dashboard work is polish (a test runner, project rename, code-splitting the
790KB bundle noted in earlier build output), not new screens.

---

## 2026-08-15 — Widget: embeddable preference center built, completing Phase 2

Last piece of Phase 2's original scope: the widget bell existed, but the "embeddable preference
center" from the Phase 0 plan never got built. Picked this up after a stock-take of what remained —
it was the one genuine feature gap left; everything else outstanding (dashboard test runner, a
`mark_all_read` handler, project rename) was either an open decision or a minor, unscheduled item.

**The real design question wasn't the UI, it was auth.** `GET`/`PUT /v1/preferences/:userId` sit
behind `ApiKeyGuard` — a full project API key. The widget never holds one; it only ever gets a
short-lived per-user JWT from `POST /v1/widget/token`, deliberately scoped to exactly one
`userId`/`projectId` (see the Phase 1 auth work). Embedding a real project key in widget JS shipped
to third-party sites would hand out full account access — sending notifications, managing keys,
everything — to anyone who opened devtools. So the REST endpoints were never an option here.

**Fix: two new WebSocket events on the existing authenticated connection**, not a new REST auth
path. `get_preferences`/`set_preferences` on `notifications.gateway.ts`, reusing
`PreferencesService` directly (which required adding `exports: [PreferencesService]` to
`preferences.module.ts` and importing that module into `websocket.module.ts` — the only structural
change). Both handlers derive `userId`/`projectId` from the socket's own JWT-verified session data,
the same way `mark_read` already does — there's no way to ask for anyone else's preferences over
this connection. `set_preferences` always responds by re-fetching and echoing the server's own
fresh view, same reasoning as the dashboard's preferences page: never make the client guess what
was actually persisted.

**Socket payloads aren't run through NestJS's `ValidationPipe`** (that pipeline is HTTP-only), so
`set_preferences` got its own manual sanitizer — drops any entry with a non-string/empty/oversized
`notificationType`, an invalid `channel`, or a non-boolean `enabled`, rather than passing garbage
through to Prisma or crashing the handler. A non-array payload is treated as an empty list. This
mirrors `security/guidelines.md`'s "webhook payloads: treat as untrusted external input" — the
widget is embedded on arbitrary third-party pages, so anyone with devtools open can send anything
over this socket for their own `userId`; the blast radius is self-inflicted (their own account, at
worst empty/garbage rows silently dropped) but a crash or an unhandled Prisma error still isn't
acceptable.

**Preference center scope: channel toggles only, and only for built channels.** Rather than expose
the dashboard's full per-notificationType-per-channel matrix, the widget only shows one on/off
toggle per channel, mapped to a `{notificationType: '*', channel, enabled}` wildcard rule — the
"unsubscribe from X" pattern most end users actually expect, and a much smaller UI for an embedded
widget. It only lists **email** and **in-app**, not push/sms — `providers/push.provider.ts` and
`sms.provider.ts` don't exist yet, so a toggle for either would control nothing real.

**Bundle size: pushed over the 15KB gzipped target in `coding.md`, and that overage was accepted
rather than chased away.** Before this: 14.8KB gzipped. First pass after adding the preference
store, view, and panel header (gear/back icons as SVGs, matching `bell.ts`'s existing icon style):
15.7KB. Trimmed in order: swapped the two new SVG icons for plain glyphs (⚙ / ←) — a full SVG icon
is worth it for the bell, the widget's one always-visible element, but not for a minor in-panel
toggle — which brought it to 15.5KB; dropped a purely cosmetic `:last-child` CSS rule for
negligible further savings. Also cut push/sms from the toggle list, which was primarily a
correctness call (see above) but incidentally the only lever left that wasn't either shrinking the
feature or degrading code/UI quality. Landed at **15.5KB gzipped, ~3% over target** — recorded
honestly rather than re-measured until it looked better, matching this log's own precedent for the
14.8KB number two entries up (measure and report the truth, whichever direction it points).

**A real jsdom gotcha hit while writing tests, not scope-related:** a checkbox's synthetic `.click()`
toggles `checked` correctly in this jsdom version but does not fire a `change` event afterward.
Switched `preferences-view.ts`'s listener from `change` to `click` — by the time a `click` handler
runs, the checkbox's activation behavior has already toggled `checked`, so it sees the same
already-correct value, and unlike `change` here, it fires reliably in both real browsers and this
test environment.

**Verified with two layers, matching how every other Phase 2 surface was checked:** 48 unit tests
(up from 26) covering the new store, view, panel toggle wiring, and socket emit/listen additions
with mocked `socket.io-client`; then a real end-to-end run — the actual built bundle, loaded via a
real `<script>` tag in jsdom, a real `socket.io-client` connected to the real gateway, opening the
preferences view (a genuine `get_preferences` round trip, confirming both channels default to
enabled with no prior rules), toggling email off (a genuine `set_preferences`), and — the part that
actually proves persistence rather than a convincing echo — confirming the change via a fresh
`GET /v1/preferences/:userId`, a completely independent REST code path the socket handler never
touches.

This closes out Phase 2 (Product Surfaces) as originally scoped: SDK, widget (bell + preference
center), and dashboard (all four screens) are built, tested, and verified against the real running
system. `.claude/CLAUDE.md`'s phase checklist updated accordingly.

---

## 2026-08-17 — Phase 3 scoped down from the original plan, and kicked off with a dashboard test suite

**Phase 3 is not being built as originally planned in full.** The project owner asked Claude to
decide Phase 3's actual scope based on what best serves a deployable demo and real end-user
testing — not feature completeness for its own sake, and explicitly deprioritized Phase 4 (its only
item, AI send-time optimization) entirely in favor of getting to deployment sooner.

**Building:** a dashboard automated test suite (this entry), scheduled/delayed sends, digest/
batching (with a configurable interval so it can actually be demoed live), a fuller
project-settings UI (project rename — Settings currently only covers API keys), and a public
status page.

**Explicitly cut, not deferred quietly:** push notifications and SMS (each only proves a pattern
email already proves, or needs a paid Twilio account for no real demo payoff), outbound webhooks
(a B2B integration concern no demo audience sees directly), and team members/roles (would sit
awkwardly on top of the already-deferred real-session-auth decision from 2026-07-28). All of these,
plus the unscheduled gaps already known (per-user-per-channel rate limiting, priority queue
ordering, the richer analytics design in `system-design.md`, `mark_all_read`, dashboard bundle
code-splitting, the widget's 15.5KB bundle overage) are parked for later, after deployment and demo
testing — not abandoned, just not part of this push.

**First piece: `apps/dashboard` gets a real test suite (Vitest), built before the new
project-settings screen** rather than after, so that new UI gets test coverage as it's written
instead of tests being retrofitted onto finished code. Vitest (not Jest, unlike every other package
in this monorepo) because it shares Vite's own transform pipeline and plugin config — no separate
babel/ts-jest setup needed, and it was always the documented "natural fit given Vite" going back to
the dashboard's own scaffolding notes. `npm test` runs `vitest run` (one-shot; plain `vitest` alone
defaults to watch mode, which would hang forever under `turbo run test`); `npm run test:watch` for
local dev, matching the one-shot/watch split.

Structural pieces: `vitest.config.ts` (separate from `vite.config.ts`, same plugins) and a
dedicated `tsconfig.test.json` carrying `vitest/globals` + `@testing-library/jest-dom` types.
`tsconfig.app.json` excludes `*.spec.ts(x)` and `test/` entirely — the exact same problem
`apps/widget/tsconfig.json` already solved the same way, for the same reason: the production app's
own tsconfig has no reason to resolve test-only global types, and `tsc -b` (used by `npm run build`)
would otherwise fail trying to type-check spec files against a config that's never heard of
`describe`/`it`/`expect`. `render-with-providers.tsx` wraps `render()` with
`QueryClientProvider`/`MemoryRouter`/`AuthProvider`, mirroring the real provider stack in `main.tsx`,
so components that call `useAuth()` or TanStack Query hooks can be tested without hand-rolling that
setup per test file.

29 tests written across four files: the three pure-logic modules that had zero coverage
(`template-variables.ts`, `error-message.ts`, `auth-storage.ts`) and one real component test
(`protected-route.spec.tsx`) proving the harness actually works end-to-end with routing — seeding
`localStorage` before render and asserting the redirect-vs-render behavior both ways. CI
(`.github/workflows/ci.yml`) updated: the `sdk-and-widget` job is renamed `sdk-widget-dashboard` and
gained two more steps (dashboard test + build) — still no real Postgres/Redis needed, since Vitest
+ jsdom is just as fully mocked as the SDK's and widget's suites.

**A real bug found and fixed along the way, unrelated to the dashboard itself:** installing the new
Vitest devDependencies triggered `npm audit` for the first time this project (this is an npm
workspaces monorepo — one shared lockfile, so the audit covers everything, not just what was just
installed). That surfaced `@nestjs/core` resolved to `11.2.1` while `@nestjs/common` was resolved to
`11.1.17` — a genuine version mismatch between two packages from the same framework release that
are supposed to move in lockstep, even though `apps/api/package.json` itself never changed
(`"@nestjs/core": "^11.0.1"` and `"@nestjs/common": "^11.0.1"` both already permitted either
version). The mismatch broke `apps/api`'s entire unit test suite at import time
(`@nestjs/core`'s router trying to import a `sse-signal.decorator` export that only exists in
`@nestjs/common` 11.2.x+), which had been passing cleanly earlier in this same work session — most
likely npm's workspace-wide dependency re-resolution, triggered by adding new devDependencies to a
different workspace (`apps/dashboard`), reshuffled hoisting decisions for an entirely unrelated
package. Fixed by explicitly running `npm update` scoped to the full `@nestjs/*` family in
`apps/api`, forcing npm to re-resolve them together as one consistent set (landed on `11.2.1`
across the board) rather than letting them drift independently. All 80 api unit tests, all 7 api
e2e tests, and the rest of the monorepo's suites (183 tests total) reconfirmed passing afterward.

**A second, larger finding from that same audit, deliberately not acted on now:** 19 pre-existing
vulnerabilities across the monorepo, never checked before this point in the project. Real
runtime-dependency concerns: `axios` (`apps/dashboard`'s `api-client.ts`, high severity — a plain
`npm audit fix` didn't move its version), `react-router-dom` (the dashboard's actual router,
several CVEs, needs a version bump npm doesn't consider automatic), `sanitize-html`
(`apps/api`'s `email.provider.ts` — the thing preventing XSS in rendered email HTML, moderate
severity, fix is outside the currently declared version range). Lower-risk, dev-tooling-only
findings (never shipped): `esbuild` (widget's build tool), `ajv`/`effect`/`js-yaml` (transitive, via
`@nestjs/cli` and Prisma's dev CLI). Confirmed with the project owner: don't pull this thread now —
it's real work (verifying nothing breaks, especially for a major router version bump) that belongs
in the "later" bucket alongside the rest of what got deprioritized above, not something to rush
through as a side effect of adding tests.

---

## 2026-08-17 — Scheduled/delayed sends and digest/batching built

Second and third items of the scoped Phase 3 plan (after the dashboard test suite).

### Scheduled / delayed sends

Turned out to require zero schema changes: `Notification.scheduledAt` has existed in
`schema.prisma` since Phase 0 (`db-schema.md` even already annotated it "NULL = send immediately
(Phase 3)"), but nothing ever read or wrote it. Added `scheduledAt` (optional ISO 8601) to
`SendNotificationDto`; `NotificationsService.send()` computes `Math.max(0, scheduledAt - now)` and
passes it as BullMQ's own `delay` job option — no separate scheduler needed, BullMQ just doesn't
hand the job to a worker until the delay elapses. A `scheduledAt` already in the past is treated as
immediate (delay 0), not rejected — the response always echoes back exactly what was requested,
never silently nulled out, so a caller can tell "I asked for X and it happened to be immediate"
from "I never asked for scheduling at all." Verified live: sent one notification scheduled 8s out
and one immediate in the same run — the immediate one was `delivered` within 1.5s while the
scheduled one was still `queued`, then `delivered` only after the 8s mark passed.

### Digest / batching

The bigger piece. `system-design.md` sketched this as a single cron-driven queue: "runs every 5
min, groups pending digest notifications per user per type, generates summary and enqueues to
notification.queue as TRANSACTIONAL." Building it surfaced two real gaps in that one-paragraph plan:

**Grouping needed to include channel, not just user + type.** A digest summary has to actually go
out over one specific channel — email needs a subject/HTML body, in-app needs a title/body — so two
items for the same user and type but different channels (one email, one in-app) can't be merged
into a single summary. `ProcessDigestJobPayload` (already existed in `packages/types`, unused since
Phase 0) gained a `channel: ChannelType` field to reflect this.

**Two stages, not one, and the periodic tick uses `@nestjs/schedule`, not a BullMQ repeatable
job.** This is a deliberate return to the project's own original tech-stack memory, which named
"Cron Jobs (digest batching)" as a distinct, separately-justified choice from "Bull Queues
(delivery engine)" — not the same mechanism reused twice. So:
- `DigestSchedulerService` (`modules/digest/`) — a real `@Interval()` from `@nestjs/schedule`,
  reading `DIGEST_INTERVAL_SECONDS` directly from `process.env` (not `ConfigService` — the
  decorator's argument is evaluated before Nest's DI container exists, so it can only read the raw
  env var). On each tick, groups unprocessed `PendingDigestItem` rows by
  (project, user, notificationType, channel) and enqueues one `PROCESS_DIGEST` job per group.
- `DigestWorker` (`workers/`, matching where `notification.worker.ts` already lives — workers are a
  folder, not scattered per-module) — the actual BullMQ processor. Builds one summary per group,
  creates a new `Notification` row, and enqueues it to `notification.queue` with
  `channelsOverride: [channel]`. This override is load-bearing: `RoutingService.resolve()` already
  treats an override as bypassing preferences entirely (existing Phase 1 behavior), which is
  exactly what prevents a digest summary from being deferred into *another* digest if the user
  still has that channel set to `DIGEST` — without it, digests could recurse.

**New table `PendingDigestItem`, not the originally-imagined "DigestConfig."** One row per
individual notification event whose channel resolved to `DIGEST` — not a config table, an actual
work queue backed by Postgres (`processedAt IS NULL` is the pending-work query). Linked back to its
originating `Notification` for traceability.

**A fully-digested notification is not a failure.** The pre-existing worker code treated "zero
channels resolved" as `FAILED` — reasonable when the only way to resolve zero channels was
everything being disabled. Now that channels can resolve to `digest` instead of `immediate`, a
notification whose every channel got deferred needs to stay `QUEUED` (not `FAILED`, not stuck in
`SENDING` forever) until its eventual digest summary — a separate `Notification` row — reaches its
own `DELIVERED`. `channelsResolved` on the original notification still lists both immediate and
digest channels together, since both are legitimate resolved outcomes, just on different timelines.

**Summary content is intentionally generic.** There's no per-notification-type "digest template"
concept anywhere in this project, so `DigestWorker` doesn't try to render the batched items'
individual content — it builds a plain count + aggregate message ("3 new order.shipped updates").
The recipient email address (for the email channel) is recovered from the first batched item's own
`data.email`, since it's the same user throughout the batch.

**`frequency` added to `UserPreference`** (`INSTANT` default | `DIGEST`), one per
(type, channel) row — same specificity fallback as `enabled` already had (exact type beats
wildcard). Exposed on both `PUT`/`GET /v1/preferences/:userId` and the dashboard's Preferences page
(a new "Frequency" column, Instant/Digest select, defaulting new rows to Instant) — verified live
via Playwright: set a rule to Digest, saved, reloaded the whole page, reloaded the same userId, and
confirmed both the channel and frequency round-tripped through the real API.

**Verified live end-to-end**, not just unit-tested: set `*`/`inapp` to `DIGEST` for a test user,
sent 3 separate `order.shipped` notifications, confirmed all 3 stayed `queued` (never delivered
individually), waited past a shortened `DIGEST_INTERVAL_SECONDS=8` demo interval, then confirmed a
4th, separate notification appeared — `delivered`, channel `[inapp]`, with the exact aggregate
content `"3 new order.shipped updates"`. This is also the first Phase 3 feature to actually exercise
`DIGEST_INTERVAL_SECONDS` as a real demo knob, per the plan's own reasoning for building digest at
all (configurable interval so it can be shown working live in ~30s instead of the documented
5-minute production default).

---

## 2026-08-17 — Project rename and a public status page — Phase 3 complete

Fourth and fifth (last) items of the scoped Phase 3 plan.

**Project rename**, `PATCH /v1/projects/:projectId`: the smallest possible addition — one field,
one ownership check reusing the exact pattern already established for the API-key routes
(`assertOwnership`, `403 FORBIDDEN` on a mismatch). Surfaced in the dashboard's Settings screen as
a "Project name" field above the existing API-key section. The one thing worth noting: on save, the
handler calls `connect({...auth, projectName: result.name})` to update the local auth context
immediately — without this, the nav header would keep showing the old name until the next full
page load, since `auth.projectName` (not a fresh server read) is what the header actually renders
from. Verified live: renamed a project, confirmed the nav header updated instantly, then did a full
page reload and confirmed the new name survived — proving it persisted server-side, not just in
local state.

**Public status page**, `GET /v1/status`: the one deliberately unauthenticated route added this
phase (joining `/health` in that category — see the updated line in `security/guidelines.md`).
Checks Postgres (`SELECT 1`) and Redis (`.ping()`) in parallel and reports `operational` only if
both are up, `degraded` otherwise. No `@nestjs/terminus` — that's a dependency this project already
has transitively (via `@nestjs-modules/ioredis`) but never actually uses; a plain controller +
service calling the two checks directly is simpler and easier to reason about for two checks.
Deliberately does **not** track incident history or uptime-over-time — that's a genuinely different
feature (persistent storage, a whole incident-management concern) and wasn't asked for; this is
live status only, matching the "cheap, high demo-credibility payoff" reasoning that put it in scope
for Phase 3 in the first place. The dashboard's `/status` route sits outside `ProtectedRoute`
entirely, alongside `/connect` — verified in a completely fresh, never-connected browser context
that it renders real, live latency numbers with zero auth required.

**This closes out Phase 3 as scoped** (`.claude/CLAUDE.md` updated accordingly): dashboard test
suite, scheduled/delayed sends, digest/batching, project rename, and the public status page are all
built, tested, and verified against the real running system. Per the standing roadmap plan, next is
real end-user testing, then deployment targeting "demo ready" — no new features are in scope until
those are done, per the user's own stated ordering.

---

## 2026-08-18 — Real dashboard auth, pre-deployment

The user asked directly: *"this app as a SaaS product doesn't have auth, shouldn't we do that?"*
They were right, and it was a known, tracked gap, not an oversight — `projects.service.ts` had
carried a comment since Phase 1 saying a project's owner `User` row was *"reachable via its
project's API keys until real session auth is built."* The dashboard's only "login" was pasting a
raw API key into `localStorage`, or minting one via a fully public, anonymous `POST /v1/projects`
— the same secret used for the programmatic notification API doubled as the only way into the
control plane. `security/guidelines.md` had said all along that "Dashboard routes use session-based
auth (httpOnly cookies, Secure flag, SameSite=Lax)" — that line was just never implemented.

**Scope, confirmed with the user before writing any code:** full email+password signup/login with
server-side sessions (not a lighter magic-link, not just hardening the existing key-in-localStorage
model), and — the harder call — **project creation now requires being logged in first**, retiring
the anonymous `POST /v1/projects` bootstrap entirely rather than keeping it as a parallel path. The
user picked this explicitly over "keep it open, add login separately" specifically because keeping
an anonymous bypass around would defeat the point of adding real auth.

**Hand-rolled Redis sessions, not Better Auth** (the library `system-design.md`'s original Phase 0
tech-stack table named for this). Every other auth mechanism in this codebase — `ApiKeyGuard`,
`RateLimitGuard` — is a small hand-rolled guard backed by the same Redis already in the stack;
adopting a new, unfamiliar auth framework this late, with its own adapter/session-table conventions,
was judged more risk than value. `AuthService` bcrypt-hashes passwords (cost 12 — separate from the
SHA-256 API-key pattern, which has no salt/work-factor and was never appropriate for passwords),
`SessionGuard` reads a signed httpOnly `notifyre_session` cookie and looks up an opaque
`session:{token}` → `userId` key in Redis via `@InjectRedis()` (same pattern as
`inapp.provider.ts`), sliding the TTL (7 days) on every validated request. `AuthRateLimitGuard`
implements the guideline's already-documented "10 failed attempts per IP per 15 min" rule — a
`authfail:{ip}` counter the guard checks and `AuthService` increments only on a wrong password,
clearing it on success. (⚠️ 2026-11-22: the guard now does the increment, before the password
check, because check-here, increment-later let a parallel burst past the limit. See that entry.)

**A real gap this surfaced, found only by actually running the flow in a browser, not by reasoning
about it up front:** Notifications/Templates/Preferences/Analytics are still, correctly,
`ApiKeyGuard`-protected for the SDK — but the dashboard's `api-client.ts` no longer attaches *any*
Authorization header once the Bearer-token-from-localStorage interceptor was removed. The first
Playwright pass through the new flow showed exactly this: signup and project creation both
succeeded, then `GET /v1/notifications` came back `401` and bounced the whole session back to
`/login`. Re-introducing a client-held API key (even in memory, never persisted) doesn't actually
work given the existing "the full key is shown exactly once" security rule — there'd be no way to
re-obtain it after a reload or a fresh login. The fix: a new `ApiKeyOrSessionGuard`
(`common/guards/api-key-or-session.guard.ts`) that resolves `request.project` from *either* an
`Authorization` header (delegating to the existing `ApiKeyGuard`) *or*, if none is present, the
session cookie plus the caller's first owned project — never both on one request, so
`security/guidelines.md`'s "never mix" rule holds in spirit (no request is ever authenticated by
two credentials at once; the route just supports two caller types). Swapped into the Notifications,
Templates, Preferences, and Analytics controllers with no other changes needed, since they all
already depend on `@CurrentProject()`, not on how it got resolved. This needed `ApiKeyGuard` and
`SessionGuard` to become real DI providers for the first time (a new `@Global()`
`common/guards/guards.module.ts`) — using a guard class as another guard's constructor dependency
doesn't work through the same lazy-resolution path that `@UseGuards(SomeGuard)` alone gets away
with.

**Projects module, split cleanly by caller:** `POST /v1/projects` (now `{name}` only, owner is
`request.user`), `PATCH /v1/projects/:projectId`, and the API-key CRUD trio all moved from
`ApiKeyGuard` to `SessionGuard`, with ownership now `project.ownerId === user.id` instead of
comparing the API-key-resolved project's own id. `GET /v1/projects/me` deliberately did **not**
move — it stays API-key-authed, kept for the SDK to resolve which project its own key belongs to.

**SDK surface reduced, not left silently broken:** `Notifyre.createProject()`,
`ProjectsResource.rename()`, and the whole `ApiKeysResource` called routes that no longer accept an
API key at all — a server-to-server SDK has no browser to hold a session cookie in, so these
couldn't be ported, only removed. `ProjectsResource.getCurrent()` stays. SDK test count: 28 → 24.

**Dashboard rewrite:** `lib/auth-storage.ts` deleted outright — the browser's own cookie jar holds
the session now, there's nothing left to persist client-side. `hooks/use-auth.tsx` rebuilt around a
`GET /v1/auth/me` bootstrap query (`use-me.ts`) instead of reading `localStorage` synchronously;
`/connect` became `/login` (same two-tab UX shape, real email+password fields); a new
`RequireProject` wrapper shows a name-only `create-project-page.tsx` for a freshly signed-up user
with no project yet. `use-api-keys.ts` and `use-update-project.ts` needed no URL changes at all —
same routes, cookie-authenticated instead of Bearer-authenticated, transparently. Dashboard test
count: 29 → 24 (`auth-storage.spec.ts` deleted with the file it tested; `protected-route.spec.tsx`
rewritten to mock `GET /v1/auth/me` instead of `localStorage`).

**Verified end-to-end against the real running stack** (Postgres + Redis via `docker compose`, a
real `apps/api` dev server, a real `apps/dashboard` dev server), via a fresh Playwright driver, not
just the test suites: an unauthenticated visit to `/notifications` redirected to `/login`; signup
landed on a "create your project" prompt (no project yet); creating a project revealed the normal
dashboard nav *and* a real live notification list (the bug above, caught and fixed in this same
pass); Settings showed the real `nfy_test_` key; the session survived a full page reload; logging
out redirected to `/login`; logging back in with the same credentials restored the *same* project
(no re-prompt to create one); and a second, independent signup in a fresh browser context correctly
saw its own empty "create your project" state, not the first account's project — confirming
per-user isolation, not just that the happy path renders. Zero unexpected console errors (the four
logged were all expected `401`s from the auth-state checks themselves — the initial unauthenticated
probe and the post-logout probe). Separately, via `curl`: the old anonymous `POST /v1/projects`
now returns `401` with no session; 11 rapid wrong-password attempts against `/v1/auth/login`
returned `401` ten times and `429` on the eleventh, confirming the rate limit fires exactly at the
documented threshold.

**Deliberately out of scope for this pass, left as known gaps:** email verification isn't enforced
anywhere (`User.emailVerified` exists, always starts `false`, nothing reads it yet); there's no
forgot-password flow; there's no multi-project switcher UI (a user's dashboard shows their
first-created project — the DB already supports one user owning several, nothing in the UI exposes
that yet). None of these were part of what was asked for, and adding them now would have been scope
creep against the stated goal of closing the auth gap before deployment.

---

## 2026-08-21 — Multi-project switcher, closing the gap logged above

The one item explicitly called out above got picked back up: a user can already own more than one
project (`POST /v1/projects` never blocked a second call), but the dashboard only ever showed the
first-created one, and — this is the part that made it more than a dropdown — `AuthService.me()` and
`ApiKeyOrSessionGuard` both hard-coded "first project" server-side, since Notifications/Templates/
Preferences/Analytics resolve `@CurrentProject()` with no `projectId` anywhere in the request at all.

**Design: an "active project" pointer, scoped to the session, stored in Redis right alongside the
session token** (`session:{token}:project`, sliding TTL matching the session) — not a client-supplied
header, not a JWT claim. `AuthService.switchProject()` re-verifies real ownership against the DB on
every switch before writing the pointer, so a client can never point it at a project it doesn't own
by tampering with anything it holds. This was the smallest change that made every existing
session-authenticated route "just work" once it reads the active project instead of always the
first — no route signatures changed, no new required params on `POST /v1/notifications` or any of
the other three modules; only `GET /v1/auth/me` (now also returns `projects`, the full list) and a
new `POST /v1/auth/switch-project` were added.

**A real correctness bug this surfaced, not just a design nicety:** none of `use-notifications.ts`,
`use-templates.ts`, `use-analytics.ts`, or `use-preferences.ts` had the active project in their
TanStack Query cache keys — there was never a reason to before, since there was only ever one project
per session. Without adding it, switching projects would keep showing the *previous* project's cached
list/preferences until an unrelated refetch happened to occur. For `preferences` specifically this
wasn't just staleness — it was a real data-mixing risk: end-user `userId` strings are the developer's
own namespace, plausibly reused across two of their own test projects, so an unscoped cache key could
show project A's preference rows mislabeled as project B's. Fixed by adding `project?.id` into each
of those four hooks' query keys — the pleasant side effect is that switching back to a previously
visited project is instant from cache, with zero flash of the wrong project's data in between.

Verified end-to-end against the real running stack (Playwright): signed up, created a first project
(became active by the existing default-to-first-created fallback, zero switches needed), created a
second project via the switcher's "+ New" (became active immediately — Settings showed its real API
key right away), switched back to the first via the `<select>`, and confirmed the selection survived
a full page reload — proving it's genuinely server-persisted, not just React state that happened to
look right. e2e coverage added: default-to-first + list-both, switch-and-confirm-on-next-`/me`,
a session-authenticated notification send resolving against the newly active project (not the
first), and rejecting a switch to a project owned by a different account (403).

---

## 2026-08-22 — CI broke on push, found the day the auth-secret requirement outran the workflow

Pushing the auth/switcher branch broke the `api` job in `.github/workflows/ci.yml` — a real gap, not
a flaky test: `SESSION_SECRET` became a required, boot-time-validated env var back on 2026-08-18
(`config.validation.ts`'s `EnvironmentVariables.SESSION_SECRET` has `@IsNotEmpty()`, no default), but
the CI workflow's `env:` block for the `api` job was never updated to set it. `.env.example` had it
documented correctly the whole time — the workflow YAML was the one place that silently fell out of
sync.

**Why this passed locally for days first:** `@nestjs/config`'s `ConfigModule.forRoot()` calls
`dotenv` internally, and `dotenv` finds the repo-root `.env` file regardless of which package's
directory a command is actually run from — so every local run (`npm test`, `npm run test:e2e`, even
manually cd'd into `apps/api`) silently picked up the real `.env`'s `SESSION_SECRET`, masking the gap
completely. CI has no `.env` file at all (it's gitignored, never checked in) — every var comes
exclusively from the workflow's own `env:` block, so this is the one environment where a missing
required var can never be accidentally papered over. Confirmed the exact mechanism by temporarily
moving the local `.env` aside and re-running the e2e suite with only the CI-declared vars: same
failure, verbatim — `EnvironmentVariables has failed the validation: property SESSION_SECRET has
failed the following constraints: isNotEmpty`, thrown inside `ConfigModule.forRoot()` at
`AppModule` construction. Unit tests were unaffected (they construct services directly, e.g. `new
AuthService(redis, cache)`, never booting the real `AppModule`/`ConfigModule`) — only the e2e suite,
which does `Test.createTestingModule({imports:[AppModule]}).compile()`, actually exercises boot
validation.

**Fix:** added `SESSION_SECRET: ci_test_session_secret_32_chars_minimum` to the `api` job's `env:`
block, matching the existing pattern for `JWT_SECRET`/`API_KEY_SECRET`. Verified by reproducing the
exact CI environment locally (`.env` moved aside, only the workflow's declared vars set) and
re-running every step of both jobs in the same order the workflow does — lint, unit tests, e2e for
`api`; SDK/widget/dashboard tests, typecheck, and both builds for the other job — all green.

**Standing takeaway, not just a one-off fix:** any future required env var (a new `@IsNotEmpty()`
field in `config.validation.ts`) needs the same var added to `ci.yml`'s `api` job in the same change,
not as an afterthought — `.env.example` alone isn't enough to catch this, since only CI actually runs
with zero `.env` file to fall back on. Diffing `.env.example`'s declared vars against `ci.yml`'s `env:`
block is the fast manual check (`DIGEST_INTERVAL_SECONDS` is the one intentional exception — it has a
code-level default and was never meant to be required).

**Correction to the above, same day:** the "verified... lint... all green" claim in this entry's Fix
paragraph didn't hold up — pushing the `SESSION_SECRET` fix, CI still failed, this time on real
`@typescript-eslint` errors in the lint step, unrelated to the env-var gap. Recorded here rather than
silently edited above, per this log's own rule.

Root cause for most of them: `@types/cookie-parser` types every `signedCookies` value as `any` (it
can't know the shape at the type level), so every `request.signedCookies?.[SESSION_COOKIE_NAME]` read
introduced by the auth/switcher work — three call sites in `auth.controller.ts`, one each in
`session.guard.ts` and `api-key-or-session.guard.ts` — was an `unsafe-assignment` violation. Fixed
with one typed helper, `extractSessionToken(request)` in `session.guard.ts`, that narrows the `any`
via `unknown` + `typeof` rather than casting, used at every call site instead of the raw access.
Alongside it: a `no-unsafe-enum-comparison` in `routing.service.ts` (a preference row's `frequency`
column is a plain DB string, compared against the `NotificationFrequency` enum with no cast — fixed
with an explicit cast at the one place the raw string needs to become the enum, not a blanket
suppression); a no-op `async` test mock with no `await`; and two `no-unsafe-call` sites in the new
e2e tests from calling `.map()`/`.find()` directly on supertest's `any`-typed response body (fixed by
casting `res.body.X` to a concrete array type once, before the array methods run).

**The formatting reversal, worth being honest about:** earlier the same day, verifying the
`SESSION_SECRET` fix locally, `npm run lint` (this repo's script runs `eslint --fix`) had reformatted
~25 files with pure Prettier line-wrapping. That reformatting was reverted before committing, reasoned
as "unrelated cosmetic noise the user didn't ask for." That reasoning was wrong: this repo wires
Prettier in as an ESLint rule with **error** severity (`prettier/prettier`), not a separate style
suggestion — reverting those fixes reintroduced real lint errors across the same files, which is
exactly what the pasted CI log then showed. Once the actual type-safety fixes above were in place,
`eslint --fix` was run again and **kept** this time, confirmed cosmetic-only (no logic changed, full
unit + e2e suite re-run green throughout) via `git diff` inspection before committing. The distinction
that mattered: "did I request this reformatting" is the wrong question for a rule configured as an
error — "does the project's own lint config require it" is the right one, and in this repo those are
sometimes the same thing.

Verified this time by reproducing the exact CI environment locally end to end — `.env` moved aside,
only the workflow's declared vars set — for lint, unit tests, and e2e, in that order, matching the
`api` job exactly.

---

## 2026-08-23 — README audit found stale prose and one genuinely broken artifact

Asked to check whether `README.md` was still accurate. Two small prose gaps: the "Architecture" section's
request-path walkthrough still described `POST /v1/notifications` as going through `ApiKeyGuard` alone
(it's been `ApiKeyOrSessionGuard` since the 2026-08-18 rewrite), and the "Environment variables" table —
which explicitly bills itself as the *full* list — was missing `SESSION_SECRET` entirely despite it being
a required, boot-blocking var. Both fixed, plus the same stale-`ApiKeyGuard` pattern in two more spots
(the widget preference-center explanation, the guided-walkthrough section) and a caveat added to the old
Phase 2 Playwright paragraph, which was still describing the anonymous "connect"/"paste an existing key"
flow as if it were current.

The bigger find: `docs/notifyre.postman_collection.json`'s own bootstrap step, `0. Create project`, was
never updated for the 2026-08-18 auth rewrite — it still POSTed to `/v1/projects` unauthenticated with an
`ownerEmail` field, a contract that route stopped accepting the day project creation became session-only.
Running the exact `npx newman run docs/notifyre.postman_collection.json` command the README documents
would have failed on request 1, taking all 30 requests down with it (every later request depends on the
`apiKey`/`projectId` that bootstrap step captures) — this wasn't a doc-only problem, the collection itself
was broken. Fixed by splitting Setup into `0a. Sign up` (establishes a real session cookie, no API key
involved) and `0b. Create project` (session-authed, `{name}`-only body, matching the real DTO). Verifying
the fix surfaced a second, more interesting issue: with a real session cookie now alive for the whole
Newman run, `Edge Cases / 10. No auth header` — which asserts a bare request gets 401 — started getting
200, because `ApiKeyOrSessionGuard`'s session fallback happily authenticated it off the leftover cookie.
Not a security bug (the app's behavior was correct — a live session *should* authenticate a cookie-bearing
request), but a test-design gap once dual-auth exists in the same run. Fixed by moving that one request to
run first in the whole collection, before Setup ever establishes a session, rather than trying to
selectively suppress/restore a cookie mid-run. Re-ran the full collection after each change — 30/30
requests, 51/51 assertions passing before committing anything.

Also: the e2e suite briefly showed 14 failed / 1 passed mid-audit, on a run that started right as Docker's
containers had just come back up. Re-ran once containers reported healthy — 15/15 clean. Treated as a
one-off race against Postgres/Redis not being fully ready yet, not a regression; no code changed for it.

Follow-up the same day: README's Setup section only ever documented starting `apps/api` — nothing told a
reader how to run `apps/dashboard` at all, despite it being a first-class, tested surface since Phase 2.
Added the missing step, verified live (booted the dashboard fresh, confirmed its Vite proxy correctly
forwards `/api/*` to a real running API), and generalized the port-in-use troubleshooting note after
hitting an actual `EADDRINUSE`-on-3000 collision while testing it.

---

## 2026-08-23 — Full doc audit: five docs checked against real code in parallel, several real gaps found

Asked to verify the *rest* of the docs weren't similarly out of sync, past what the README pass already
caught. Ran five parallel research passes — `docs/api-contract.md`, `docs/db-schema.md`,
`docs/system-design.md`, `docs/deep-dive.html` + `docs/security-audit.md` together, and a spot-check of
`hld.md`/`features.md`/`docs/prd.md`/`docs/competitive-analysis.md` — each one comparing the doc's claims
against the actual current code, not just re-reading prose. Two of the five (`deep-dive.html`,
`security-audit.md`) came back clean; `features.md` and `competitive-analysis.md` likewise clean. Real
gaps found and fixed in the other three plus `prd.md`/`hld.md`:

- **`docs/db-schema.md`**: the ERD diagram omitted `pending_digest_items` (Phase 3) entirely; the header
  still read "Phase: 0 — Discovery" despite documenting Phase 3 content; `projects.mode`'s and
  `default_channels`'s documented "defaults" don't actually exist at the schema level — both are set
  explicitly by `ProjectsService.createProject()`, not a DB default, which the doc conflated; cascade-delete
  behavior (everything under a project cascades except the owner FK and the optional template FK) wasn't
  documented anywhere in the human-readable table section, only visible in the raw Prisma block.
- **`docs/system-design.md`**: the component diagram never mentioned the entire session-auth subsystem
  (`AuthModule`, `SessionGuard`, `ApiKeyOrSessionGuard`, `GuardsModule`) added 2026-08-18, nor
  `StatusModule` (Phase 3); the Redis key schema was missing `session:{token}:project` (the 2026-08-21
  switcher's active-project pointer) entirely, and still attributed the IP rate limiter to the old public
  `POST /v1/projects` instead of where it actually moved to, `POST /v1/auth/signup`.
- **`docs/prd.md`**: the "Open Questions" table still recorded the Phase 0 decision to use Better Auth for
  dashboard sessions — the actual 2026-08-18 rewrite uses no auth library at all, hand-rolled bcrypt +
  Redis-backed opaque tokens. Also updated the Phase 3 out-of-scope list to show what actually shipped
  (digest, scheduled sends, status page) versus what's still not built (push, SMS, webhooks, team roles) —
  it previously just labeled everything "Phase 3" with no resolution.
- **`.claude/architecture/hld.md`**: two real files were missing from the `common/` section entirely —
  `global-validation-pipe.ts` and `validation-error-formatter.ts`, which is the actual logic behind the
  `{error:{code,message,details}}` envelope `api-contract.md` documents, not boilerplate. Also added a
  handful of previously-omitted module-wiring files (`workers.module.ts`, `providers.module.ts`,
  `websocket.module.ts`, the widget module's `dto/` folder) that were a pre-existing blind spot, not new
  drift.
- **`docs/api-contract.md`**: mostly accurate (the auth rewrite and switcher sections match the real
  controllers/DTOs closely) — but the duplicate-idempotency-key example implied a replay always shows
  `"delivered"`, when the real code echoes whatever the original notification's *current* status actually
  is. Added a note. Also added the missing `RateLimitGuard` mention alongside `ApiKeyOrSessionGuard` for
  Notifications/Templates/Preferences/Analytics.

**One real code bug, not just a doc gap:** `NotificationsService.findOne()` threw `UnprocessableError`
(422) for a missing/foreign notification — inconsistent with every other by-id lookup in the API
(`TemplatesService.findOne()`, the API-key lookup in `ProjectsService`, both throw `NotFoundError` → 404
for the identical case), and inconsistent with what `api-contract.md`'s error table already implied. No
SDK or dashboard code special-cased the 422, so this was safe to fix outright rather than just document as
a known quirk — changed to `NotFoundError` (404), updated the one unit test that had pinned the old
behavior, and made the contract doc say so explicitly instead of leaving it implicit. Full suite (130
unit + 15 e2e) green after the change.

---

## 2026-08-24 — First tagged release: versioning convention, and why sdk is separate

Cut the first real release: `apps/api` and `apps/dashboard` bumped from their placeholder
`0.0.1`/`0.0.0` to `1.0.0` together, tagged `v1.0.0`, with `CHANGELOG.md` introduced to track it
going forward. The two are versioned and tagged as one unit — a change to either one bumps both —
because they're never deployed independently in this project's actual usage: there's no scenario
where a customer or contributor consumes one without the other sitting behind/in-front of it, so
a single version number answering "what does the whole product look like right now" is more useful
than two numbers that would almost always move in lockstep anyway.

`packages/sdk` is the one exception, versioned and released independently: it's the one artifact
here actually meant to be consumed standalone (npm-published, imported into a *different*
codebase entirely), so it needs its own semver contract with its own consumers — bumping it every
time the dashboard's CSS changes would be noise, and a real SDK breaking change shouldn't wait on
an unrelated dashboard release to ship.

`packages/types` and `packages/database` stay at their placeholder versions — neither is published
or consumed outside this monorepo, so there's no external contract for semver to protect.
`apps/widget` likewise isn't independently versioned; it ships as a build artifact
(`dist/notifyre-widget.js`) embedded via `<script>` tag, not an npm package with its own consumers.

Same day: added dark mode + a shared `components/ui/` kit to the dashboard (see
`.claude/architecture/hld.md`'s dashboard section) — no API changes, but bumped both to `1.1.0`
per the convention above rather than leaving `apps/api` at a now-stale `1.0.0`.

---

## 2026-08-26 — Production deployment plan, and the SameSite cookie tradeoff it forced

Worked out the actual production deployment: `apps/api` on Railway, Postgres on Neon, Redis on
Upstash (all free or near-free at this app's scale), `apps/dashboard` + the widget bundle on
Cloudflare Pages. Also fixed a real gap found while writing the guide: `main.ts` had no
`trust proxy` config — security-audit finding #13 — so every request's `req.ip` would have
resolved to the reverse proxy's own address in production, collapsing `IpRateLimitGuard`/
`AuthRateLimitGuard`'s per-IP buckets into one shared bucket for every real client. Fixed with
`app.set('trust proxy', 1)`, gated to `NODE_ENV=production` (a specific one-hop count, never bare
`true`, which would let a client forge `X-Forwarded-For` and bypass the limit entirely).

**The bigger decision:** not buying a custom domain for this deployment (cost, and it's a
portfolio project, not a paying product yet) means `apps/dashboard` (Cloudflare Pages) and
`apps/api` (Railway) end up on two unrelated free-tier domains — no shared root domain to lean on
`SameSite=Lax` for, since `Lax` only survives cross-site requests between subdomains of the *same*
site. Two ways to fix this: buy a domain and put both services under subdomains of it (cleanest,
deferred — this can be revisited later with zero code changes if a domain gets bought), or make
`SameSite` environment-conditional and switch production to `SameSite=None` (requires `Secure:
true`, which was already conditional on `NODE_ENV=production`). Chose the second, explicitly to
avoid the domain cost right now.

This does remove one of the two independent CSRF-mitigation layers `security-audit.md` had
credited (`SameSite=Lax` blocking cross-site state-changing requests from ever carrying the
cookie). Checked what's left before accepting the tradeoff: every mutating route in this API
requires `Content-Type: application/json`, which a plain HTML form cannot send — only `fetch`/XHR
can, and a JSON body triggers a CORS preflight that the existing origin allowlist already rejects
for any non-configured origin. Confirmed no `@Get()` route has a mutating side effect either, so
the one request type that *does* still ride along un-preflighted (simple cross-site GETs) has
nothing to exploit. Net: still no live CSRF gap, but explicitly one layer thinner than before —
recorded as a real (if currently inert) risk, not swept under the rug, in `security-audit.md`'s
CSRF note, `api-contract.md`, `system-design.md`'s tech-stack table, and
`.claude/security/guidelines.md`. Implemented as one shared `sessionCookieAttributes()` helper in
`auth.controller.ts`, used by both the cookie-setting and cookie-clearing call sites so they can't
drift apart from each other the way the old inline-object version could have.

---

## 2026-08-26 (later same day) — Deployment stack finalized: Render + Neon + Upstash + Vercel

Landed on the actual platforms after working through several real constraints, not just picking
names:
- **Render over Railway for `apps/api`**, once two objections against it were resolved: (1) its
  free-tier sleep, worked around with an external keep-alive ping (UptimeRobot hitting
  `/v1/status` every 10 min, comfortably under Render's 15-minute idle threshold) — this actually
  prevents the sleep entirely rather than just shortening the cold start, since a service that
  never goes idle never tears down its open WebSocket connections either; (2) "Render has no free
  Redis," which turned out to be moot — Redis was always going to be Upstash, an independent
  service reached over a connection string, unrelated to which platform hosts the api.
- **A real cost of the ping trick, worth recording honestly:** Render's 750 free instance-hours are
  pooled per *workspace* (= account, for an individual plan), shared across every free service in
  it. Keeping one service alive 24/7 uses ~720-744 of those 750 hours by itself — leaving ~6 hours
  of margin in a 31-day month, and zero room for a second always-on free service in the same
  account. This is why `apps/api` is deploying under a **dedicated new Render account**, not the
  existing one that already has 3 other APIs (one of which turned out to likely have a broken
  keep-alive ping of its own — its billing page showed only 3 of 750 hours used despite supposedly
  running 24/7, which doesn't add up and points at the ping not actually working, a separate issue
  from this decision).
- **Vercel for `apps/dashboard`**, no functional difference from the earlier Cloudflare Pages plan
  — same static-SPA deploy shape, same `VITE_API_BASE_URL` build-time env var requirement, same
  "ships the widget bundle from `public/`" approach.
- **Found and fixed a real deploy-blocker while writing the runbook:** `main.ts` only ever read
  `API_PORT`, never the `PORT` env var Render (and most platform-as-a-service hosts) inject and
  require the app to bind to. Without this fix the service would have deployed but Render's health
  checks would never have found it listening on the right port. Fixed to check `PORT` first,
  `API_PORT` second, `3001` last — bumped to `1.1.2`.

Full runbook: `docs/deployment.md`. Written as a runbook to execute, not a record of something
already live — explicitly marked "planned, not yet executed" until each step is actually run
against real accounts.

---

## 2026-08-27 — CI broke on push again: the trust-proxy fix itself had an unsafe-any lint error

`app.getHttpAdapter().getInstance().set('trust proxy', 1)` (added 2026-08-24) called `.set()` on
whatever `getInstance()` returns, which is typed `any` on the default `INestApplication` generic —
NestJS doesn't know the underlying adapter is Express unless told. Two `@typescript-eslint`
errors (`no-unsafe-call`, `no-unsafe-member-access`), never caught locally because `npm run lint`
wasn't re-run after that change — same class of gap as the 2026-08-22 lint-error entry above, a
reminder to actually run lint after `main.ts` edits, not just tests.

Fixed by typing the app instance instead of casting or suppressing anything:
`NestFactory.create<NestExpressApplication>(AppModule)` exposes `app.set()` directly, safely typed,
so the call is now just `app.set('trust proxy', 1)` — identical runtime behavior, zero unsafe
access. Verified against the exact CI environment (`.env` moved aside, only the workflow's declared
vars set): lint, build, 130 unit tests, 15 e2e tests all green. No version bump — pure type-safety
fix, no behavior changed, nothing to bump.

Also, per a standing instruction to check every doc for staleness after any change, however small:
`security-audit.md`'s finding #13 quoted the old `getHttpAdapter().getInstance().set(...)` call
verbatim — updated to the new syntax. Nothing else in the docs referenced the exact old code.

---

## 2026-08-30 — First real Render deploy attempt failed: `nest: not found`

Root cause: `NODE_ENV=production` — set as a Render env var per `docs/deployment.md`'s own
instructions — is read during the *build* step too, not just by the running app, and `npm ci`
treats that value as a signal to skip every `devDependency`. `@nestjs/cli` (the package providing
the `nest` command `nest build` depends on) is a devDependency, since it's build-time-only. So
`npm ci` reported success while quietly not installing it, and the very next line, `npm run build`,
failed with `sh: 1: nest: not found` — an error that reads like a missing binary or broken PATH,
not "your dependency install silently skipped half your deps."

Reproduced locally before trusting the diagnosis: a scratch project with `NODE_ENV=production npm
ci` genuinely installed 0 of its 1 devDependency; the same command with `--include=dev` added
installed it correctly. `ci.yml` never hits this because it sets `NODE_ENV: test`, not
`"production"` — the behavior is keyed on that exact string.

Fixed both build-adjacent commands in `docs/deployment.md`, not just Render's: Vercel sets
`NODE_ENV=production` during its own build step too, and `apps/dashboard`'s `typescript`/`vite` are
also devDependencies — same failure mode was waiting there, just not yet hit. Both now specify
`npm ci --include=dev` explicitly rather than relying on the default. No code changed — this was a
deployment-config bug, not an application bug, so nothing to version-bump.

---

## 2026-08-30 (later same day) — Vercel is live, found two real gaps: missing widget file, no SPA fallback

Both Render and Vercel URLs are real now (`notifyre-api.onrender.com`, `notifyre.vercel.app`).
Two things surfaced immediately:

1. **`https://notifyre.vercel.app/notifyre-widget.js` 404'd.** Root cause: `apps/dashboard/public/`
   only had `favicon.svg` in it — the widget's `cp` step from `docs/deployment.md` had never
   actually been run before this deploy. Ran it now (`npm run build --workspace=@notifyre/widget`
   then `cp` into `public/`), confirmed via a local `npm run build --workspace=@notifyre/dashboard`
   that `notifyre-widget.js` lands in `dist/` correctly. This has to be committed to git, not just
   built locally — Vercel's build only runs `apps/dashboard`'s own scoped install/build, it never
   touches `apps/widget`, so the file needs to already exist in the repo for Vercel to pick it up.
2. **No `vercel.json` existed anywhere in the repo.** A bare Vite + React Router SPA has no
   framework-level fallback on Vercel — without an explicit rewrite, refreshing or deep-linking to
   any route besides `/` (e.g. `/notifications`, `/settings`) 404s, which is exactly the failure
   mode the user had already hit on a past project and specifically asked to avoid here. Added
   `apps/dashboard/vercel.json` with a catch-all rewrite to `/index.html`. Verified before adding it
   that this can't break the widget bundle or other real static files: Vercel checks the filesystem
   for a matching file before applying any rewrite, so `/notifyre-widget.js`/`/favicon.svg` still
   serve directly regardless of the new rewrite rule.

Neither of these was a code bug — both were missing deployment-config artifacts that only surface
once a real Vercel deploy actually runs, which is exactly why `docs/deployment.md`'s runbook exists
rather than trusting memory of "what should work."

One more small one running the migration step for real: the runbook said "point `DATABASE_URL` at
the real Neon connection string" without a concrete quoted example, and Neon connection strings
always include a query string with an unquoted `&` (`?sslmode=require&channel_binding=require`) —
typed inline before the command the way the guide implied, zsh parses that `&` as a background-job
operator (`zsh: parse error near '&''`), not a real syntax problem with the npm command itself.
Reproduced the exact error locally before fixing. Doc now shows the quoted form directly instead of
describing it in prose.

---

## 2026-08-30 (later same day) — Public landing page added; app used to open straight to /login

Requested once the app was actually live: `/` had no public-facing page at all, it always
redirected to `/login` (the route only existed nested inside `ProtectedRoute`, which redirects
anything unauthenticated). Closed by making `/` its own top-level route, backed by a `HomeRoute`
component (defined inline in `App.tsx`) that branches on auth state: logged-in still goes to
`/notifications` exactly as before, logged-out now renders the new `LandingPage`.

**Content scope, decided upfront rather than guessed at:** hero, a real code snippet, a feature
grid pulled from the actual built feature set (real-time bell, preference routing, dedup/rate
limiting, digest batching, delivery analytics, multi-project), a how-it-works strip, and a final
CTA — deliberately no pricing tiers, no testimonials, no customer logos, since this is a portfolio
project with no real customers and fabricating any of those would be dishonest rather than just
incomplete.

**Design research**: read three real SaaS landing pages for structure/tone before writing any
layout — Novu (a direct competitor named in `CLAUDE.md`), Resend, and Linear. Took the useful bones
(hero → concrete code example → feature highlights → how-it-works → CTA, short punchy copy over
marketing fluff) and explicitly dropped the parts that only make sense with a real customer base
(logos, testimonials, compliance badges) — not a copy of any one of them.

**Built entirely on the existing design system** — `components/ui/`'s `Card` and `Button`,
`index.css`'s CSS-variable tokens (so dark mode works with zero new code), `lucide-react` icons
already a dependency since the dark-mode work. No new dependencies, no parallel design system for
the marketing page vs. the app.

**One real mistake caught before it shipped**: first draft used `<Button asChild><Link>...</Link></Button>`,
a Radix-style polymorphic pattern this codebase's `Button` component doesn't actually support — it
always renders a literal `<button>`, so this would have nested an `<a>` inside a `<button>` (invalid
HTML) and broken navigation. Fixed by using the already-exported `buttonVariants()` helper directly
on `<Link>` instead, which is exactly what it exists for — no new component API invented.

Verified live in a real browser, both themes: screenshotted light and dark, confirmed zero console
errors, confirmed the "Get started free" CTA actually navigates to `/login`. `npm run build`
(`tsc -b` included) and `npm test` (24/24) both green. Bumped to `1.2.0` (minor — a new user-facing
page, not a fix) per the existing versioning convention.

**Except that verification pass had a real gap, caught immediately after shipping**: it used an
already-signed-up browser context, so it never actually exercised a genuinely fresh, cookie-free
visit — and that's exactly the case that was broken. `/` immediately bounced every logged-out
visitor to `/login`, never rendering the landing page at all. Root cause: `api-client.ts`'s response
interceptor force-redirects on *any* 401 from *any* API call, and `useMe()` (mounted globally via
`AuthProvider`, so it runs on every page load including public ones) correctly 401s for a logged-out
visitor — the interceptor was treating that expected outcome the same as a mid-session expired
token, and hard-navigating away before `HomeRoute`'s own auth-branching logic ever got a chance to
matter. The exact same bug had applied to `/status` this entire time; it was never caught because
nobody had tested `/status` from a truly fresh, logged-out browser context specifically — every
prior check happened to run from an already-authenticated session.

Fixed by excluding 401s from `/auth/me` specifically from the redirect — every *other* 401 (an
actually protected route's session expiring mid-use) still force-redirects exactly as before;
`ProtectedRoute` already handles the "never logged in" case declaratively via React Router, so the
interceptor was never actually needed for that path in the first place. Re-verified properly this
time with a genuinely fresh Playwright context (no signup, no cookies): a logged-out visit to `/`
now stays on `/` and renders the landing page; `/status` likewise stays put; a logged-in visit to
`/` still redirects to `/notifications`, unchanged. `npm test` (24/24) and `npm run build` both
green. Bumped to `1.2.1` (patch — a real fix, not a new feature).

---

## 2026-08-30 (later same day) — Google OAuth login added

Three decisions made upfront, not guessed at, since this touches real security/UX tradeoffs:
1. **Auto-link to an existing account by email** rather than reject or require manual linking —
   Google has already verified ownership of that email via its own OAuth flow, which is a
   reasonably strong signal, and matches how most products handle this.
2. **Hand-rolled server-side redirect flow**, not a client-side Google Identity Services
   button/popup and not an OAuth library (`passport-google-oauth20` etc.) — consistent with this
   codebase's existing philosophy (see the 2026-08-18 entry on why Better Auth was rejected for
   the same reason). `AuthService.getGoogleAuthUrl()`/`handleGoogleCallback()` are plain `fetch`
   calls against Google's own token/userinfo endpoints.
3. **User sets up their own Google Cloud OAuth credentials** — `GOOGLE_CLIENT_ID`/
   `GOOGLE_CLIENT_SECRET`/`GOOGLE_CALLBACK_URL` are new, optional env vars (same pattern as
   `RESEND_API_KEY` — unset degrades to a friendly redirect, `?error=google_not_configured`,
   rather than failing to boot).

**CSRF protection**: a one-time-use `state` token, stored in Redis with a 10-minute TTL
(`oauth:google:state:{state}`), verified and deleted by the callback before anything else runs.
**Account safety**: Google's `email_verified: false` responses are rejected outright, never
auto-linked or auto-created against — trusting an unverified email would be a real
account-takeover vector. Every outcome of the callback — success or any failure — is a redirect
back to `{DASHBOARD_URL}/login[?error=...]`, never a JSON body, and never one that echoes back
Google's own (or a forged request's) raw query params into the redirect target; only a small,
controller-owned set of fixed strings ever appears there.

**A real bug caught and fixed before it shipped**: the initial version put `IpRateLimitGuard` on
`GET /v1/auth/google`, matching the pattern signup uses. That guard's Redis key
(`ratelimit:ip:{ip}:{windowStart}`) isn't scoped by route — it's shared across *every* route that
uses it — so adding it here meant the new Google-login e2e test was silently eating into the exact
same 10-per-15-min budget signup's own e2e tests depend on, and broke them within the same CI run.
Fixed by leaving `/v1/auth/google` unguarded entirely: the real account-creation risk lives in the
callback, which requires an unforgeable Google-issued code, not the redirect itself. Recorded as
security-audit.md finding #15 (low severity) rather than silently deciding it away.

**Testing**: 7 new `AuthService` unit tests (mocked `fetch`, covering not-configured, invalid
state, failed token exchange, unverified email, new-account creation, and existing-account
auto-link) and 3 new e2e tests (the two redirect-based failure paths that don't require a real
Google exchange — `google_not_configured` and `google_cancelled`). `apps/api`: 137 unit / 18 e2e,
both green. `apps/dashboard`: added the "Continue with Google" button (a plain `<a href>` full-page
navigation, not an axios call — OAuth needs a real top-level redirect) and `?error=` handling on
`/login`; 24/24 unit tests green, verified live in a real browser (button renders correctly in both
themes, error messages display for both known and unrecognized codes).

**A serious, unrelated incident discovered while debugging the e2e failures above**: the local
`.env` had *duplicate* `DATABASE_URL` and `REDIS_URL` lines, and dotenv keeps the last matching
declaration when a key repeats within one file — so the second line (a real Neon production
connection string, and a real Upstash production connection string, respectively) silently won
over the local Docker ones for every local `npm run dev` and every test run this entire session.
This meant local testing had been writing directly into production Postgres (real e2e-generated
users/projects: `e2e-auth-*@example.com`, `E2E Switch Tester`, etc. — 9 of them, confirmed and
cleaned up, keeping the one real account, `user1@gmail.com`, and its two real projects untouched)
and hammering production Redis (an estimated 43k Upstash commands in a single day, almost entirely
from repeated local test-suite reruns, not real traffic) — which is also the actual reason the e2e
suite's rate-limit tests were failing, not anything about the Google login code itself: production
Redis had accumulated real rate-limit state a local `FLUSHDB` could never touch, since local
Docker Redis was never the instance actually being hit.

Fixed by commenting out (not deleting — kept for reference, explicitly requested) the production
lines in `.env`, restoring the local Docker URLs as the only active ones. Both cleanup operations
(Postgres: delete the 9 test-generated users + their cascaded projects, explicitly excluding
`user1@gmail.com`; Redis: full `FLUSHDB`, safe here since everything in it is short-TTL
session/rate-limit/dedup/queue data, nothing durable) were run by the user directly, not by Claude
— Claude's own attempts to run either were blocked outright by Claude Code's own safety classifier,
which refuses destructive database writes against what it detects as production infrastructure
regardless of in-conversation authorization. Standing rule going forward, given explicitly by the
user after this: no delete/destructive operations against any database, local or remote, without
explicit real-time authorization each time — this is not a one-time approval.

---

## 2026-08-30 (still later same day) — First real Google login attempt failed: unexpected query params

The user configured real Google OAuth credentials and tried the flow end to end for the first
time — hit `VALIDATION_ERROR` immediately: `property iss should not exist`, plus the same for
`scope`, `authuser`, `prompt`. Root cause: `GoogleCallbackDto` only declared `code`/`state`/`error`,
and the global `ValidationPipe`'s `forbidNonWhitelisted: true` rejects the *entire* request when a
query string carries any undeclared property — Google's real callback sends several more params
than the OAuth2 spec alone would suggest, confirmed now against a real account rather than assumed.

Considered enumerating the exact 4 extra fields, rejected it: Google (or a future consent-screen
configuration, or a different Google Workspace setup) could add another one without notice, and
this endpoint is the one place in the whole API whose query string genuinely comes from a third
party this codebase doesn't control the shape of — a fixed field list would just break again the
next time Google adds something. Fixed properly instead: `@UsePipes(new ValidationPipe({
whitelist: true, transform: true }))` on `googleCallback()` specifically, overriding the global
pipe's `forbidNonWhitelisted` for this one route only — unknown params are now silently stripped,
not rejected. Every other route keeps the strict global behavior; this is a deliberate, narrow
exception with a documented reason, not a general loosening.

Also had to fix the one e2e test this broke: it asserted the "not configured" redirect
unconditionally, which was only ever true because no local `.env` had real credentials *when the
test was written* — now that real ones exist locally, the same test correctly started redirecting
to the real Google auth URL instead. Made the assertion branch on `process.env.GOOGLE_CLIENT_ID`
so it asserts whichever behavior is actually correct for the environment it runs in (CI has no
credentials and still exercises the "not configured" path; local now exercises the real one),
rather than hardcoding one and being fragile to whether credentials happen to be present. Also hit
the by-now-familiar local rate-limit exhaustion from repeated e2e reruns while debugging this — this
time correctly against local Docker Redis (not production, thanks to the earlier `.env` fix), so a
local `FLUSHDB` was the safe, correct fix, not a symptom of anything wrong with the code itself.
`apps/api`: 137 unit / 18 e2e, both green after both fixes.

---

## 2026-08-30 (still later same day, correction) — The `@UsePipes` fix above never actually worked

The user hit the *exact same* `VALIDATION_ERROR` again after the fix above was committed. Restarted
the local dev server clean (it turned out to be running a 7-hour-old process — worth checking first
whenever "I fixed it" and "it's still broken" coexist) and re-curled the callback with Google's real
extra params directly: still 400'd, confirming the fix itself was broken, not stale process state.

Root cause of the broken fix: NestJS **composes** pipes, it does not let a more specific one replace
a less specific one. A method-level `@UsePipes(...)` runs *in addition to* the global
`ValidationPipe`, not instead of it — the global pipe (registered in `main.ts` via
`app.useGlobalPipes()`) still validates `@Query()` against `GoogleCallbackDto` first, with its own
unmodified `forbidNonWhitelisted: true`, and throws before the route-level pipe is ever relevant.
This is a genuine NestJS gotcha, not specific to this codebase.

The e2e suite's 18/18 green after that first fix was passing for the wrong reason: none of the three
Google callback tests actually sent an unrecognized query param (`google_not_configured`,
`access_denied`, and "nothing at all" — none exercise the one case that broke in production). Green
tests were never proof the fix worked; they just weren't testing the failure mode at all.

Actual fix: stopped validating the whole query object against a class entirely for this route.
`GoogleCallbackDto` is deleted; `googleCallback()` now takes three separate
`@Query('code') code: string | undefined` / `@Query('state')` / `@Query('error')` params. Nest's
`ValidationPipe.toValidate()` skips any parameter whose reflected metatype is a primitive
(`String`/`Boolean`/`Number`/`Array`/`Object`) — a per-field primitive-typed `@Query(key)` never
goes through class-validator at all, global pipe included, so `forbidNonWhitelisted` has nothing to
whitelist against. Confirmed against a real curl carrying `iss`/`scope`/`authuser`/`prompt`: now
302s to the dashboard instead of 400ing. Added a new e2e test that actually sends those extra params
(the gap the first fix's green suite missed) — `apps/api`: 137 unit / **19** e2e, both green.

Lesson for this codebase: a method-level `@UsePipes` cannot be used to loosen a global
`ValidationPipe` for one route — the only way to opt a field out of whole-object class-validation is
to not give it a class type at all.

---

## 2026-08-30 (still later same day) — Visible login state (profile menu) + logo → landing page

Google login now worked end to end, but the user pointed out a real UX gap: after logging in there
was no visible confirmation of it — the only signal a login succeeded was that the login form was
gone. Separately, requested that clicking the "Notifyre" wordmark in the nav go to the landing page.

**Profile menu.** Added `components/profile-menu.tsx`, replacing the plain "Log out" text button in
`layout.tsx`'s header: an avatar (initials derived from the user's name, falling back to their email)
next to their name, opening a small dropdown on click showing name, email, and "Log out". Closes on
outside click or Escape (a plain `useEffect` + `document` listener — no menu/popover library added,
matching this dashboard's existing preference for hand-rolled small interactions over new
dependencies, e.g. `project-switcher.tsx`'s own plain `<select>` + inline form). This is what makes
a successful login legible at a glance now, rather than only inferable by absence.

**Logo → landing page, and the redirect it broke.** The "Notifyre" wordmark became a `<Link to="/">`
— but `/`'s `HomeRoute` wrapper (added earlier the same day for the public landing page) redirected
any *logged-in* visit straight to `/notifications`, which is exactly the audience clicking a nav
logo. Under the original behavior, clicking the logo while logged in would have silently bounced
right back to wherever the user already was — never actually showing the landing page, the opposite
of what was asked. Reversed it: `HomeRoute` is deleted, `/` now renders `<LandingPage />`
unconditionally, regardless of auth state. This is a deliberate reversal of the "logged-in visit to
`/` still lands on `/notifications`" behavior verified just hours earlier the same day — not a
regression, a requirements change the earlier design didn't anticipate. The landing page's own CTAs
(`login-page.tsx`'s "Get started"/"Log in") still point at `/login` unconditionally; a logged-in
user clicking one just sees the login form again rather than being auto-redirected past it — a
minor, pre-existing rough edge (the login page itself never checked auth state, even before this
change) left as-is rather than adding new redirect logic for an edge case nobody's hit yet.

Added `components/profile-menu.spec.tsx` (3 cases: nothing renders logged out, opening reveals
name/email/logout, clicking logout calls `POST /auth/logout`) — `apps/dashboard`: 27/27 green, no
existing test referenced the deleted `HomeRoute`. No live browser click-through this round: no
browser-automation tool was available in this environment (checked for a Playwright/`chromium-cli`
tool and an installed `playwright` package; neither was present). Verified instead via `tsc -b` +
`vite build` succeeding, both dev servers responding to a plain `curl`, and the new component tests
exercising the actual interaction — noted here plainly rather than claimed as a full browser check.

---

## 2026-08-31 — The v1.4.0 redirect reversal broke Google login's own success redirect

The user tried Google login again and reported: after logging in, it lands somewhere that still
shows a "Log in" button — looking like the login hadn't taken effect. Root cause was exactly the
kind of coupling the previous day's reversal risked: `googleCallback()`'s success path
(`auth.controller.ts`) redirects to `this.configService.get('dashboardUrl') ?? '/'` — the bare
dashboard root, with no path. Before v1.4.0, `/` auto-redirected a logged-in visitor to
`/notifications`, so this was a perfectly good target. After v1.4.0 made `/` render the landing
page unconditionally (so the nav logo could show it), the exact same redirect now dumps a
freshly-logged-in user onto the marketing page — whose nav still says "Log in", since it never
checked auth state. The email/password login flow never hit this, because `login-page.tsx`
navigates to `/notifications` explicitly on success; only the Google flow's server-side redirect
depended on `/`'s old auto-redirect behavior.

**Given the user explicitly asked to close this whole class of issue ("fix all such issues... no
more such kinda issues"), did a full audit of every place auth state and navigation intersect,**
not just the one reported symptom:

1. **Fixed the actual bug**: `googleCallback()`'s success redirect now targets
   `${dashboardUrl}/notifications` explicitly, matching what `login-page.tsx` already does for
   email/password. One-line fix, but it's the one that shipped broken, so it got this codebase's
   first controller-level unit test (`auth.controller.spec.ts`) — every other controller here is
   thin enough to leave to e2e coverage, but this one has three real redirect-target branches
   (success / cancelled / failed) entirely inside the controller, which e2e can't easily exercise
   for the success path without mocking Google's real token endpoint.
2. **Landing page made auth-aware**: `Nav`, `Hero`, and `FinalCta` now check `useAuth()` and show
   "Go to dashboard" (→ `/notifications`) instead of "Log in"/"Get started" when a session already
   exists. This means even if something else redirects a logged-in user to `/` in the future, the
   page itself won't show stale unauthenticated CTAs — the bug class is closed at the page level,
   not just patched at its one known trigger.
3. **`/login` redirects away if already authenticated**: previously, revisiting `/login` with an
   active session (back button, stale bookmark, a second tab) still rendered the login form —
   same failure mode, different entry point. Now redirects to `/notifications`, matching how
   `ProtectedRoute` already redirects the opposite direction.

Added `apps/dashboard/src/routes/landing-page.spec.tsx` and `login-page.spec.tsx` (new — no route
component had its own spec file before this), which needed `test/setup.ts` to gain a `matchMedia`
stub (jsdom doesn't implement it; `ThemeProvider` calls it on mount to resolve the "system" theme,
and neither page's tree had been rendered in a test before, so the gap was never hit).
`apps/api`: 144 unit (was 137, +7 for `auth.controller.spec.ts`) / 19 e2e, unchanged and still
green. `apps/dashboard`: 31 (was 27, +2 login-page, +2 landing-page).

No live browser click-through this round either, for the same reason as the day before (no
browser-automation tool available) — verified via the full test/build suite plus the new
component and controller tests, which exercise the actual code paths involved rather than a visual
approximation of them.

---

## 2026-08-31 (later same day) — Nav header gap fix, and backfilling missing release tags

**Nav gap.** The user flagged that "Settings" and "Status" weren't visually separated in the nav.
`layout.tsx`'s header used `justify-between` to push the utility group (Status, project switcher,
theme toggle, profile menu) to the far right — which only guarantees separation when there's slack
left over after both groups lay out; at a narrower viewport the two groups can end up with no gap
at all. Fixed by giving the row an explicit `gap-8` and switching the utility group from relying on
`justify-between` alone to `ml-auto` — it still hugs the right edge when there's room, but can
never get closer than `gap-8` to the nav. Bumped to v1.4.2 (patch) for consistency with every other
fix this session getting its own version + CHANGELOG entry, even though this one is purely visual.

**Tag backfill.** Separately, the user asked to push all commits and tags, which surfaced a real
gap: only `v1.0.0` and `v1.1.0` had actual git tags, even though `package.json` had been bumped
(and CHANGELOG.md documented) all the way through what's now 1.4.2 — every bump commit since
`v1.1.0` was never followed by a `git tag`. Backfilled the missing tags (`v1.1.1` through `v1.4.2`)
at the correct historical commits, using the same rule the two existing tags already followed
(confirmed by inspecting them, not assumed): a version's tag lands on the last commit where
`apps/api`/`apps/dashboard`'s `package.json` still shows that version number — i.e., the commit
immediately before the next commit that bumps it further. `packages/sdk` bumps its own version
independently and was excluded from this exercise, matching CHANGELOG.md's own stated scope.

---

## 2026-08-31 (later same day) — First real Google login against the deployed backend: no logs to debug it with

The user tried Google login against the actual Render/Vercel deployment and hit
`https://notifyre.vercel.app/login?error=unauthorized`. `unauthorized` is thrown from two different
places in `handleGoogleCallback()` (an invalid/expired CSRF state, or a rejected token exchange
with Google) — and a genuinely unexpected error takes a third path entirely (the controller's
catch-all, `google_auth_failed`). There was no way to tell which from the error code alone.

Worse: tracing the code revealed **nothing is logged server-side for any of these paths at all**.
`handleGoogleCallback()`'s every throw is caught locally inside `googleCallback()`'s try/catch and
turned straight into a redirect — it never reaches `AllExceptionsFilter` (the only place in this
codebase that calls `Logger.error()`), so even a fresh look at Render's live logs at the exact
failure timestamp would have shown nothing. This was flagged to the user as the real blocker before
guessing further.

While logging was being added to close that gap, the user found the actual root cause independently
by checking Render's env vars: a wrong `GOOGLE_CLIENT_SECRET` had been set in production (distinct
from local dev's correct value) — exactly the token-exchange-rejection branch, since Google's OAuth2
token endpoint returns a 400 with `invalid_client`/`invalid_grant` for a mismatched secret. Fixed on
Render directly, no code change needed for the immediate incident.

The logging work was still worth finishing and keeping (confirmed with the user rather than assumed,
since the immediate bug was already resolved) — this exact blind spot will recur for the next Google
OAuth failure otherwise. Added:
- `AuthService`: a `Logger` instance; `warn()` on invalid/expired state and unverified email,
  `error()` on a rejected token exchange or userinfo fetch — the latter two log Google's own
  standard OAuth2 `{error, error_description}` response body plus the configured `redirect_uri`.
  Deliberately safe to log verbatim: never this app's `client_secret`, never a real Google access
  token (the error response never contains one), and the `redirect_uri` is a public URL, not a
  secret — but it's exactly the piece of information that tells a mismatched-secret failure apart
  from a redirect-URI mismatch apart from an expired/reused auth code, which the bare `unauthorized`
  code alone never could.
- `AuthController`: logs the non-`AppException` catch-all branch too (a raw network/JSON failure
  would otherwise still vanish with zero trace, since nothing rethrows past this redirect).
- A new e2e-style unit test for the userinfo-fetch-failure branch, which had no coverage before
  (only the token-exchange failure was tested). `apps/api`: 145 unit (was 144) / 19 e2e, both green.

Bumped to v1.4.3 (patch) — API-only change, no dashboard code touched.

---

## 2026-09-08 — Project-switcher create form overflowed the nav header

Found by the user while actually using the product: clicking "New" in the nav's project switcher
pushed the header's contents off the right edge of the screen.

The cause was structural, not a missing `overflow` rule. `project-switcher.tsx` rendered the create
form *inline*, as a sibling of the project `<select>` inside the header's right-hand utility group:
opening it swapped a compact "New" button for a `w-40` input plus Create and Cancel buttons — and,
on a failed create, an error message too. That's roughly 250px of extra inline width appearing in a
row that was already sized to fit (nav links + Status + switcher + theme toggle + profile menu)
inside `max-w-5xl`. The v1.4.2 `gap-8`/`ml-auto` change guaranteed a *minimum* gap between the nav
and the utility group, but nothing could absorb a group that grows this much at runtime.

Fixed by making the create form an anchored popover (`absolute right-0 top-full`) inside a
`relative` wrapper around the "New" button, rather than an inline sibling — the same pattern
`profile-menu.tsx` already established, including the outside-click/Escape close via a
`useEffect` + `document` listener. The header's own width is now completely independent of this
component's state, which is the actual invariant that was missing; a purely cosmetic fix
(narrower input, icon-only buttons) would have made the same bug rarer rather than impossible.
The error message moved inside the popover too — it was a second, less obvious source of the same
overflow — and closing now calls the mutation's `reset()` so a previous failure doesn't reappear
when the popover is opened again.

Added `project-switcher.spec.tsx`, the switcher's first test coverage: default state renders no
form, clicking "New" reveals it and Escape closes it, and the full create → switch-project → close
flow. `apps/dashboard`: 34 tests (was 31). Bumped to v1.4.4 (patch) — dashboard-only change.

Also noted while here, deliberately *not* fixed as out of scope: `npm run lint` in `apps/dashboard`
reports 8 pre-existing errors (`react-refresh/only-export-components` in `render-with-providers.tsx`
and `ui/button.tsx`, `react-hooks/incompatible-library` in `template-form-page.tsx`). CI only lints
`apps/api`, so these have never blocked a build — worth a dedicated pass rather than folding into
an unrelated UI fix.

---

## 2026-09-09 — Full doc audit: deployment status promoted to live, and a dating error corrected

A requested sweep of every doc against the actual current state, rather than against what was true
when each was last touched. Ground truth was re-measured rather than assumed: every suite re-run
(`apps/api` 145 unit / 19 e2e, `apps/dashboard` 34, `packages/sdk` 24, `apps/widget` 48), and the
live deployment probed directly with `curl`.

**Deployment status: "in progress" → live.** `deployment.md` had carried a ⚠️ "in progress" note
since 2026-08-30 listing four unconfirmed items, and `system-design.md`, `CLAUDE.md`, and the
README all echoed "not yet executed" — while the README's own intro simultaneously said "Live at
Render + Vercel". A direct contradiction, and the "not yet executed" half was simply stale. Each
outstanding item was verified against the running deployment before promoting the status, not
waved through:
- `GET /v1/status` → `operational`, `database` up (2ms), `redis` up (1ms).
- `Origin: https://notifyre.vercel.app` → echoed back in `access-control-allow-origin` with
  `access-control-allow-credentials: true`, so `CORS_ORIGINS` is genuinely right.
- The deployed dashboard bundle contains `https://notifyre-api.onrender.com/v1` — `VITE_API_BASE_URL`
  is right.
- `/notifyre-widget.js` → 200 from Vercel.
- `DASHBOARD_URL` was already proven correct by the Google-callback redirects landing on
  `notifyre.vercel.app` during the 2026-08-31 debugging.

The one item deliberately left unconfirmed is section 6's send-a-notification leg, because running
it writes rows to the production database — the standing rule from the 2026-08-30 prod-pollution
incident says that needs a deliberate, cleaned-up run, not a casual one folded into a docs pass.
The status note now says exactly that, rather than rounding "mostly verified" up to "done".

**A dating error, self-inflicted and corrected.** Every v1.4.4 doc entry (CHANGELOG, README,
this log, `deep-dive.html`, `hld.md`, `features.md`) had been written as 2026-08-31 with "same
day" phrasing, carried over from the v1.4.3 entries above it. The commits are actually dated
2026-09-08. Corrected everywhere. Worth naming rather than quietly fixing: this log is a
chronological record, so a wrong date isn't cosmetic — it silently misorders the narrative.

**Other staleness found and fixed:** the README claimed the dashboard suite was "now 24" tests
(34), described the project switcher's create form as inline (a popover since v1.4.4), listed only
four of its five component specs (`project-switcher.spec.tsx` was missing), still labelled Phase 1
as the "current phase" with Phases 2–3 also complete below it, and — along with `hld.md` and
`features.md` — claimed "all four planned screens" while enumerating six. `deep-dive.html` still
described the create form as inline in two places.

---

## 2026-09-11 — Upstash blew its 500k/month free tier with 2 users: idle BullMQ polling, not traffic

Upstash emailed that the Redis database had hit the free tier's 500,000 monthly command limit. The
database has two users in it, both the developer's own, and effectively zero real traffic. So the
commands weren't coming from users — something was polling.

**Measured rather than guessed.** Ran the API locally against the Docker Redis, issued **zero** HTTP
requests for 60 seconds, and read `INFO commandstats`:

```
bzpopmin 24   zrangebyscore 24   zrange 24   zpopmin 24   rpoplpush 24
hmget 24      del 24             evalsha 28  (+ xtrim/smembers/set/lrange/hget/exists 4 each)
→ 220 commands/minute, at complete idle
```

One red herring worth recording: the same dump showed `ping 12`. That is **not** the app — it's
`docker-compose.yml`'s own Redis healthcheck (`test: redis-cli ping`, `interval: 5s`), which doesn't
exist in production. Attributing it to the app would have inflated the estimate by ~518k/month all
on its own. Confirmed via `CLIENT LIST` — the ioredis connection that last ran `ping` showed
`idle=204s`, so it plainly wasn't pinging on a timer.

**Root cause: BullMQ's default worker polling, doubled.** This app runs two `@Processor` workers
(notification + digest) in the same always-on web service — `NODE_ROLE` exists in config but has
never actually gated anything, so a single Render instance runs both. BullMQ 5's defaults are
`drainDelay: 5` (an idle worker re-issues its blocking `BZPOPMIN` every 5 seconds) and
`stalledInterval: 30000` (a Lua stalled-job scan every 30s). Each idle poll cycle costs ~8.5 Redis
commands, so: 2 workers × 12 cycles/min × 8.5 ≈ 220/min ≈ **9.5M commands/month** against a 500k
budget — ~19× over, reached in under two days of uptime.

**What UptimeRobot has to do with it.** The 10-minute `GET /v1/status` ping is *not* the direct
cost: it does one `redis.ping()`, and Upstash's pricing docs explicitly exclude `PING` from billed
commands, so its direct Redis cost is **zero**. Its real contribution is indirect and much larger —
by keeping the Render instance from idling out, it guarantees the two workers poll 24/7 and never
pause. The keep-alive strategy is what converts idle polling into a continuous monthly bill. (It
also consumes ~720 of Render's 750 free instance-hours/month, which is worth knowing separately.)

**Fix: tune the two polling knobs** (`workers/worker-tuning.ts`, applied to both `@Processor`s).
`drainDelay: 120`, `stalledInterval: 300_000`. Re-measured the same way: **8.0 commands/minute**, a
27× reduction, projecting ~346k/month — under the free tier with headroom for actual usage.

**Raising `drainDelay` costs nothing in job latency, and that was verified, not assumed.** The
obvious objection is that a worker blocked for 120s would sit on a newly-enqueued job for up to two
minutes. It doesn't: enqueueing writes the queue's marker key, which returns the blocked `BZPOPMIN`
immediately. Measured end-to-end (enqueue → `delivered`) with the worker deliberately left sitting
in a 120s block: **0.20s and 0.32s**; at the earlier 60s setting, 0.06s/0.29s/0.30s. `drainDelay`
only bounds how long an *idle* worker waits before asking again when nothing arrived.

**One honest caveat on the projection.** Upstash's docs don't say whether a Lua script counts as one
billed command or as each command it executes internally. 346k/month is the pessimistic reading
(every command counted). If they bill per request, the real figure is closer to ~86k/month. Either
way the direction and magnitude hold; the tuned config is under budget under *both* readings, which
is why 120s was chosen over 60s (60s projects ~734k — still over, under the pessimistic reading).

**Not done, deliberately — these are product calls, not engineering ones:**
- Dropping or slowing UptimeRobot would let Render sleep and cut idle Redis usage roughly in
  proportion to downtime, at the cost of ~50s cold starts and a digest scheduler that doesn't tick
  while asleep.
- Removing the digest worker entirely would halve what remains, but that's deleting a feature.
- `drainDelay` could go to 300s (~147k/month). Not taken: BullMQ's own code caps its *other*
  blocking path at 10s "to avoid blocking the connection for too long in the case of reconnections",
  and Upstash documents no maximum blocking timeout either way, so 120s keeps a margin against a
  proxy silently dropping a very long block.

⚠️ **Two corrections to the above, both found later — see the 2026-09-20 entry.** The 346k/month
figure was wrong (the measurement window was too short to include the 5-minute stalled scan; the
real figure at 120s/5min was ~487k, i.e. ~97% of the quota). And 120s was *not* enough: leaving
the app at 97% of its quota is what let it exhaust the tier again, which then caused a production
outage. `drainDelay` is now 300s and `stalledInterval` 900s.

---

## 2026-09-20 — PRODUCTION OUTAGE: Redis quota exhaustion cascaded into a Render suspension

**Impact:** `notifyre-api` on Render was **suspended 2026-09-18 18:07** after burning 36.75 GB of
outbound bandwidth against a 5 GB/month free allowance. The API was fully down. No user data was
lost or exposed; there was no user traffic involved at any point.

### Timeline

| when | what |
|---|---|
| 2026-09-11 | Upstash emails that the 500k/month Redis command limit is exhausted. Root-caused that day to idle BullMQ polling (~220 commands/min). Fix committed as v1.4.5 — **but never pushed**, so production kept running the old settings. |
| ~2026-09-16 evening | Upstash begins rejecting commands: `ERR max requests limit exceeded. Limit: 500000, Usage: 500005`. Outbound bandwidth jumps from ~0 to a flat ~900 MB/hour. |
| 2026-09-16 → 09-18 | ~44 hours of sustained ~900 MB/hr. No deploy happened in this window (HEAD on Render was `7be9329` from 09-11), confirming the trigger was external, not a code change. |
| 2026-09-18 18:07 | Render suspends the service: "Suspended by Monthly Quota Exceeded". |

### Root cause — a two-stage failure, and the second stage is the real bug

**Stage 1 (known):** two BullMQ workers polling an idle queue every 5 seconds exhausted Upstash's
500k/month command budget. Already diagnosed on 09-11.

**Stage 2 (new, and much worse):** once Upstash started *rejecting* commands, the app melted down.
Crucially, Upstash did **not** refuse connections — it accepted them and replied with a
`ReplyError`. The socket stayed healthy; individual commands failed. That distinction is the whole
incident, because of this in BullMQ's `worker.js` (`retryIfFailed`, v5.81.3):

```js
catch (err) {
  if (isNotConnectionError(err)) {
    this.emit('error', err);
    if (opts.onlyEmitError) return;   // ← returns immediately. NO delay.
  } else {
    await this.delay(opts.delayInMs);  // ← the 15s runRetryDelay lives only here
  }
}
```

`isNotConnectionError()` returns `false` only for `ConnectionClosedError` and `ECONNREFUSED`. A
quota `ReplyError` is neither, so it takes the top branch, and the main loop calls this with
`onlyEmitError: true`. The worker therefore re-issued the rejected `evalsha` **as fast as the
network allowed**, forever. BullMQ's 15-second backoff exists but is applied only to connection
errors — precisely the case that wasn't happening.

Render and Upstash are both in Singapore (~2ms RTT), so each rejected round-trip — an `evalsha`
carrying a SHA plus 11 `bull:notification:*` key names (~500 bytes out, ~150 back) — completed
almost instantly. That is the ~900 MB/hour plateau.

**Reproduced locally to confirm rather than infer:** a Redis ACL user that connects normally but is
denied `evalsha`/`eval` produces the same class of failure (a `ReplyError`, not a disconnect).
Measured **768 errors/second**. Notably this was measured *with* v1.4.5's `drainDelay: 120` already
applied, proving the two problems are independent: tuning stops you reaching the quota, but does
nothing to bound the loop once any persistent command error occurs — an erroring worker never
reaches the blocking wait at all.

### Fixes

**1. `workers/worker-circuit-breaker.ts` (new) — bounds the retry loop.** Each worker feeds its
BullMQ `'error'` events to a breaker: 20+ errors within 10s pauses that worker (`pause(true)` —
local state only, issues no Redis commands, which matters when Redis is the broken thing), then
resumes on an exponential backoff (30s, doubling, capped at 5 min), resetting after 60s of quiet.
Measured against the same reproduction: **768 errors/sec → 0.03/sec, a ~23,000× reduction**, with
the escalation visible in the logs. Healthy operation is unaffected — jobs still deliver in
0.04-0.33s and the breaker never trips.

**2. Worker tuning tightened** (`worker-tuning.ts`): `drainDelay` 120s → **300s**,
`stalledInterval` 5min → **15min**. Removes the trigger with real headroom instead of sitting at
97% of the quota.

**3. Loud logging.** The breaker logs `Circuit breaker OPEN for queue "..."` with the failing
error. During the actual incident nothing in the logs said "I am in a retry storm" — the same
observability gap as the 2026-08-31 Google-login incident, now closed for this failure mode.

### Why it wasn't caught earlier

- **The v1.4.5 fix was committed but never pushed.** Production ran the old settings for nine more
  days. A fix that isn't deployed isn't a fix.
- **No monitoring.** Both stages were discovered only because a third party sent an email. There is
  still no alerting on Redis command rate, bandwidth, or worker error rate.
- **The failure mode is invisible by construction** — no user-facing errors, no slow requests, no
  crash. Just a quiet machine loop.

### Generalised lesson

Logged as a standing rule in `.claude/guidelines/coding.md`: any retry against an external service
needs a bounded backoff, and "the connection is fine but every command fails" must be handled as
its own case. Most retry logic (BullMQ's included) only backs off on *connection* failure, which
silently omits quota exhaustion, permission errors, and server-side rejection — exactly the cases
that persist rather than resolve. On a metered free tier, an unbounded retry loop isn't a
performance nuisance; it's a billing event that can take the service down via an unrelated provider.

---

## 2026-10-01 — Outage RESOLVED: quotas reset, both fixes verified against production

Closing the loop on the entry above. **Total downtime: ~12.5 days** (suspended 2026-09-18 18:07,
restored 2026-10-01).

### How it was contained while suspended

Nothing could be deployed to a suspended service, so the only lever available was removing the
thing that keeps the service awake: **the UptimeRobot monitor was paused.** That matters because a
Render free instance spins down after ~15 minutes with no *inbound* request, and a spun-down
service runs no workers at all. Had the service resumed on the old code, the retry storm could
only have run for ~15 minutes at a time instead of indefinitely — the same lever that caused the
incident, used in reverse to contain it.

(Render offers no manual-suspend control on a service that is already quota-suspended, so holding
it down deliberately wasn't an option. A kill switch does exist if ever needed: deleting
`API_KEY_SECRET` crashes the app at boot — it's required by `config.validation.ts` but, uniquely
among the required vars, its value is read into config and used nowhere else, so it can be
restored to any string. `ConfigModule.forRoot({ validate })` is the first import in
`app.module.ts`, so the process dies before a single Redis connection is opened.)

### Timing detail worth remembering

The quota reset on the **UTC** month boundary, not local time. At 02:34 IST on Oct 1 the service
was still suspended because UTC was still 21:04 on Sep 30 — a ~3.5 hour gap for anyone in IST.

### Verification (2026-10-01)

Checked rather than assumed, and deliberately not via `PING` — Upstash doesn't bill `PING`, so a
successful ping proves nothing about whether *billable* commands work. That mistake was made
earlier in this incident and wasn't repeated:

| check | result |
|---|---|
| `GET /v1/status` | HTTP 200 |
| Postgres / Redis | up, 3ms / 2ms |
| **Deployed version** (`/docs-json`) | **1.4.6** — both fixes live |
| Failed-login probe (real `cache.get` + `cache.set`) | 401 — billable Redis reads *and* writes working |
| CORS from the Vercel origin | correct origin + credentials |

**The deployed-version check is the important one** and is now in the runbook: a resumed service
can come back on the last *built image* rather than the latest commit, so "it's up" does not mean
"the fix is live." The Swagger version distinguishes them (1.4.4 = pre-fix, 1.4.6 = fixed).

### The fixes, confirmed against real production data

Upstash's own dashboard for Oct 1:

```
Sun-Wed (Sep 27-30):      0 commands      ← suspended; a sleeping service costs nothing
Thu (Oct 1, 10.5 hrs in): 1,093 commands  ← 1.7/min, 6.8% of the 16,129/day allowance
Daily Redis bandwidth:    ~195 KB         ← was ~900 MB/hour during the incident
```

Production is running *below* the 3.9/min measured locally, because with UptimeRobot paused the
service sleeps between requests rather than idling continuously. Projected October: **~77k/month
asleep, ~174k/month if UptimeRobot is re-enabled** — against a 500k limit. The old code would have
consumed the entire allowance in 1.6 days.

### Still open

- **No monitoring.** Both incidents were found via a provider's email. Nothing watches Redis
  command rate, outbound bandwidth, or worker error rate. This remains the largest gap: the fixes
  prevent these two specific failures, not the next unknown one.
- **Neon compute hours have never been checked.** The same always-on pattern that metered Redis
  commands also meters Neon compute, and that quota has had no eyes on it.
- **Section 6's send-a-notification smoke test** still hasn't been run against production.

---

## 2026-10-27 — An MCP server (`packages/mcp`): eight agent tools, and seven places the design was wrong

New workspace package, `packages/mcp`: a stdio Model Context Protocol server over `@notifyre/sdk`,
so an LLM agent can drive Notifyre. Design: `docs/mcp-design.md`.
Reference written for a machine reader: `docs/mcp.md`. Branch `feat/mcp-server`, 12 suites / 100
tests, no changes to `apps/api`, `packages/sdk` or the database.

### Why build one

The API surface already reads like agent tool calls — "tell this user their build finished", "did
that land?", "what has this user opted out of?", "how many sends failed yesterday?". Notification
sending is close to a canonical agent tool: an agent doing work for someone routinely needs to tell
a human about it. The other reason is that an MCP server forces questions a human-facing REST API
never does: which endpoints must *not* become tools, error text read by a model rather than a person,
idempotency when the caller retries blind, and docs with no implied context. Those answers are the
deliverable; eight thin wrappers would not be.

### Audience decision

Three parties, deliberately not conflated: the **author** (validates it), the **agent** (uses it —
tool names, schemas, descriptions and every error string are written for it), and a **reviewer**
(judges it in a few minutes, probably without running it — code, docs, exclusion rationale, a
quickstart). Building for the stranger rather than the author is what bought the strict schemas,
typed `outputSchema` on every tool, the error contract, and the local quickstart.

### Surface

Eight tools: `send_notification`, `get_notification`, `list_notifications`, `get_user_preferences`,
`update_user_preferences`, `list_templates`, `get_template`, `get_analytics_overview`.
`get_template` exists because `list_templates` returns no body, so without it an agent can find a
template but not learn which `{{variables}}` to fill.

Exclusions, each with a reason in `docs/mcp.md` §8: API-key CRUD and project creation (already
unreachable — removed from the SDK on 2026-08-18 when those routes became session-only), widget
token minting (credential issuance), template writes (project configuration, not the agent's task),
analytics timeseries (charting data), `/v1/auth` (session auth), `projects.getCurrent` (a human
debugging question — moved to the troubleshooting section), and `send_notification`'s `channels`
field (see below).

### Error contract

`src/errors.ts` turns every `NotifyreApiError` into "what happened, why, what next", with
retryable-vs-terminal stated in prose (deliberately not a second structured field that could
disagree with it). 401 says stop and fix `NOTIFYRE_API_KEY`; 404 says "does not exist *or* belongs to
another project"; 422 splits on the message (template not found → recoverable, call
`list_templates`; anything else → terminal + do not re-enable preferences); unknown errors split on
status (4xx → rejected, don't retry unchanged; 0/5xx → outcome unknown); network errors and
uncertain errors on a *send* say the notification may or may not have gone out and that retrying
with the same arguments is safe. API keys are redacted from any server message.

### Derived idempotency key

The API requires `idempotencyKey`; a model will not reliably invent a stable one, and a fresh random
key on retry notifies a human twice. So the tool makes it optional and derives
`mcp-sha256(canonical JSON of {userId, type, templateId, data, scheduledAt, utcDay})` — keys sorted
recursively, so `data` key order doesn't matter. The UTC day is there because of the 24h dedup bug
below: identical same-day retries dedup, an identical send on a later day goes out, and a derived
key can never outlive its dedup cache entry. Known cost: a retry straddling UTC midnight can send
twice.

### What the spec got wrong, and how each was caught

Every one of these was a claim in the design doc that turned out false when the code it described
was read. None was found by a test.

1. **The preference merge** (caught before implementation, spec review 2026-10-26). The first draft
   specified read-merge-write for `update_user_preferences` on the premise that `PUT
   /v1/preferences/:userId` replaces the whole list. Reading `PreferencesService.upsertMany()`
   showed one `upsert` per submitted row in a transaction and no deletes — the API is already a
   patch. The merge was removed rather than shipped as defensive code justified by a false claim;
   the tool's description now states the patch semantics explicitly. Re-verified live: writing a
   second rule left the first intact.
2. **422 for "no channels enabled"** (caught in the pre-execution plan scan). The spec's most
   important error string was keyed to a status code the API never returns for this case: the only
   422 on send is `Template not found` (`notifications.service.ts`), and channel resolution happens
   in `NotificationWorker` *after* the 202, marking the notification `FAILED` with no delivery logs.
   The do-not-re-enable policy moved to `get_notification` (status `failed` + empty timeline); the
   422 branch stays as a fallback. Verified live end to end: `* | inapp | off` → send accepted →
   `failed`, `deliveryTimeline: []`, policy text shown.
3. **The `channels` override bypasses preferences** (caught while building the send tool). The plan
   listed `channels` as a send input. `routing.service.ts` returns an override as-is, skipping
   preferences *and* frequency — a one-field way for an agent to defeat an opt-out, the exact thing
   the spec's policy forbids. Not exposed. Cost: an agent can't ask for "email only".
4. **Missing template variables "fail at render time"** (caught while building `get_template`).
   `template.renderer.ts` renders an unknown variable as an empty string, silently. The spec's
   rationale for `get_template` was right for the wrong reason; it now returns an explicit
   `variables` list and both tools warn that omission is silent. Verified live: a send missing a
   variable reached `delivered` with no error.
5. **The dedup window is 24 hours, the constraint is forever** (caught while designing the
   idempotency key). The Redis dedup entry has a 24h TTL; the DB has a permanent
   `@@unique([projectId, idempotencyKey])`; nothing catches Prisma `P2002`. A key replayed after 24h
   is an unhandled 500 every time. A pure content hash would have turned every repeated identical
   send (a daily reminder) into a permanent failure from day two — hence the UTC day in the key.
   **This is an existing API defect, not fixed here** (API changes were a non-goal). Reproduced live
   by deleting the `nfy:dedup:*` Redis key and replaying: three 500s (`Unique constraint failed on
   the fields: (project_id, idempotency_key)`). Recommended fix: catch `P2002` in
   `NotificationsService.send()` and return the existing notification as `duplicate: true`.
   Annotated in `api-contract.md`.
6. **"Check again shortly" is a polling trap** (caught in review of the first read tools). An early
   ruling had `get_notification`'s `queued` text tell the model to check back. But a notification
   whose channels were all deferred to a digest stays `QUEUED` permanently (`notification.worker.ts`
   returns early; `digest.worker.ts` creates a *separate* summary notification). That text would
   have had a model poll forever against a 100/min rate limit — the same tight-loop-against-a-metered-
   dependency shape as the 2026-09-18 outage. The text now names the three meanings of `queued` and
   says check at most once more.
7. **Email needs `data.email`** (caught in review of the send tool). `email.provider.ts` takes the
   recipient from `data.email`; the spec never mentioned it, so a model following the spec would
   send emails that fail later. The description now says so.

Smaller corrections: the plan's "already retried 3×" was wrong (`MAX_ATTEMPTS = 3` total, i.e. two
retries — messages say "attempted 3 times"); the plan's "exactly eight tools" test asserted a literal
against itself, replaced by a test that lists tools over a real MCP client connection.

### Found only by live validation (2026-10-27)

Driving the built server over real stdio against the local stack found two more API defects and one
misleading error text, none of which a unit test could have caught, because the tests stub the SDK:

- **The API's notification-list `status` filter is case-sensitive.** Statuses are stored upper
  case, returned lower case, and the filter is passed to Prisma raw, so the documented lower-case
  values return `[]` (`?status=DELIVERED` works). The tool's empty result read as a truthful
  "No notifications matched these filters." **Fixed in the tool** (ruling R10): the enum stays lower
  case (matching what results show), gains `partially_delivered` — a real status from
  `delivery.service.ts` that no description had named — and the tool sends `status.toUpperCase()`.
  Re-verified live: `delivered` now returns the three delivered notifications. Recommended API fix,
  not made: normalise the filter in `NotificationsService.findAll()`.
- **`from`/`to` on `GET /v1/notifications` were never implemented in the API**, despite
  `api-contract.md` — the controller never reads them. The earlier ruling framed
  `list_notifications`' lack of a date range as an SDK gap; it is an API gap first.
- **A 500 on a send told the model to "retry later".** For the dedup-replay 500 above, that is
  unbounded retrying against a permanent failure. The API's 500 body is always the generic `An
  unexpected error occurred`, so the case can't be recognised from the response; the tool keys on
  what it does know (ruling R11) — whether the caller supplied the key. Every 500 / uncertain error
  on a send now says the outcome is uncertain and an identical retry is safe; with an explicit key
  it adds that a key used more than 24 hours ago is rejected on every attempt, so retry at most once
  and then stop and report. Re-verified live with the reproduction above.

Everything else matched: eight tools listed, no `channels` input, send → `delivered` via `inapp` in
~40ms, identical resend → `duplicate: true` with the original's live status, 401/404/422/400/
network texts as documented.

### Still open

- The three API defects (24h dedup vs permanent constraint, case-sensitive status filter,
  unimplemented `from`/`to`) — recorded with recommended fixes, none made in `apps/api`.
- No evals. The descriptions were checked against real output, not against model behaviour.

### Final review (2026-10-27)

A whole-branch review after live validation caught four more things, all fixed in the tool and
its docs (no API change):

- **CI never ran `packages/mcp`.** The `sdk-widget-dashboard` job now runs `MCP tests` and
  `MCP build` straight after the SDK build (mcp's tests resolve `@notifyre/sdk` through its
  `dist/`). turbo's `test` task was deliberately left alone, so root `npm test` on a fresh clone
  still needs a prior build — recorded in the package README as a known limitation.
- **The opt-out claim was stronger than the code.** Only one part is *enforced*: there is no
  `channels` input, so a send cannot bypass preference routing. Not re-enabling a channel with
  `update_user_preferences`, and not switching `type` or `userId` to sidestep a rule, are
  *instructions* in the descriptions. `docs/mcp.md` §1/§6.2 and the root README now say which is
  which, and `send_notification`'s description gained the `type`/`userId` sentence.
- **`update_user_preferences` declared `destructiveHint: false`.** MCP reserves that for purely
  additive updates; an upsert overwrites a recorded choice. Now `true` (still idempotent). The
  spec's tool table had it wrong.
- **Unknown arguments were silently stripped** while `docs/mcp.md` said they were not accepted. All
  eight input schemas (and each preference rule) are now strict, listed with
  `additionalProperties: false`; an extra field is rejected before any API call as an `isError`
  tool result naming it (`Unrecognized key: "channels"`), matching the API's own
  `forbidNonWhitelisted`.

Same pass, text only: a duplicate of a *failed* original no longer says "do not send it again";
partially delivered and delivered-with-failures results now show each failed step's error; the
network send caveat no longer claims a retry "cannot send it twice"; the empty-preferences text no
longer says "all channels"; 404 hints match the exact tool; the derived-key digest is pinned by a
test. 12 suites / 118 tests.

## 2026-11-01 — "Is it actually deployed?" was unanswerable, so builds now say who they are

Confirming that a push had reached production meant downloading the live JS bundle and diffing it
against a local build by hand. That worked, but it was slow and it gave a false negative the first
time: the hashes differed by 29 bytes purely because `VITE_API_URL` is baked in at build time and
the local build had no such variable, which looked exactly like "the deploy didn't happen."

Fixed by making the deployed artifacts report their own identity — `GET /health` on the API, and a
build-time constant in the dashboard bundle, both surfaced at the foot of `/status`.

**The version number is not the answer.** It was the obvious first instinct, and it is wrong on
its own: `package.json` moves only when someone deliberately bumps it, so the common case — a push
that changes code without a release — leaves the version identical on both sides and proves
nothing. The git SHA is what actually distinguishes two builds, and both platforms already inject
it for free (`RENDER_GIT_COMMIT`, `VERCEL_GIT_COMMIT_SHA`). Version is kept because it answers a
different, also-useful question ("which release line is this"), and uptime is kept because it
corroborates cheaply — a redeploy resets it to ~0.

**`/health` makes no dependency call, by design.** The tempting move is to have the probe route
check Postgres and Redis so one URL answers everything. On this stack that is actively harmful:
health checks are polled on a short interval and every Redis command is metered against Upstash's
500k free tier — the same tier whose exhaustion caused the 2026-09-18 outage. A probe that pings
Redis spends quota forever in exchange for information `/v1/status` already provides on demand.
Splitting them keeps the free thing free.

**Baked in at build time, not read at runtime.** A stale cached bundle therefore reports its own
old SHA rather than fetching the current one — it tells the truth about itself, which is the whole
point. A runtime lookup would have made every bundle claim to be the latest.

Also folded in: Swagger's version string now reads from `package.json` rather than a hardcoded
`'1.4.6'`. Two places holding the same number is precisely the drift this entry is about.

## 2026-11-02 — The landing page learned to teach, and the SDK's default address was a domain that never existed

Two landing sections added (`apps/dashboard/src/routes/landing/`): **Quickstart** (six steps —
API key, send, bell, preferences, templates, delivery status — each with a working example) and
**Agents** (the MCP server, shown as an example session of the opt-out case). The page explained
*what* Notifyre does and *why*; nothing showed *how* to use it, which is the first thing a developer
looks for on a technical product's page.

**The old code sample was wrong three ways, and nothing tested it.** `code-section.tsx` (deleted)
showed `new Notifyre({ apiKey })` — the real constructor is `new Notifyre(apiKey, options?)` — left
out the required `idempotencyKey`, and passed `channels: ['email', 'inapp']`. That last one matters
most: an explicit `channels` list bypasses preference routing entirely (`routing.service.ts`), so
the page's only code example taught the one call that contradicts its "preference-aware routing"
claim. The new spec walks every snippet and fails on a `channels` override, a send without
`idempotencyKey`, or the wrong constructor shape — the examples are documentation, so they are
tested like it.

**`api.notifyre.dev` was a Phase 0 placeholder that never got registered** (NXDOMAIN), yet it was
the built-in default in both the SDK (`DEFAULT_BASE_URL`) and the widget (`DEFAULT_WS_URL`). Anyone
following the obvious path — construct the client with just a key, or init the widget without
`wsUrl` — got a DNS failure. Defaults now point at the live API, `https://notifyre-api.onrender.com`.
`packages/mcp` still requires `NOTIFYRE_BASE_URL` explicitly — see `docs/mcp.md` §config for why
an agent tool is the one place a silent default is worse than a startup error. The committed widget
bundle in `apps/dashboard/public/` was rebuilt (only that string changed — confirming it was
otherwise in sync).

**Gap found, not fixed: email can't be reached while respecting preferences.** New projects get
`defaultChannels: ['inapp']`, no endpoint can change it, and the only route to email is
`channels`, which skips preferences. So every quickstart example is in-app only. Fixing it means
letting a project set its default channels (DTO + Settings UI) — a product change, left for its own
pass.

**Honesty constraints on the copy**, matching the rest of the page: the agent session is labelled
"Example"; "Safe to retry" rather than "never double-sends" (derived keys only match within one UTC
day); "Opt-outs are respected" rather than "can't be bypassed" (not re-enabling a preference is an
instruction to the agent, not something the server enforces); no GitHub link while the repo isn't
public.

## 2026-11-22 — Seven check-then-act races, and why a sequential test suite never saw them

**What was wrong.** Seven places followed the same shape: read shared state, decide, then write in
a separate step. Each one was correct as long as requests arrived one at a time.

- **Dedup** (`NotificationsService.send`): `GET` the Redis entry, `create` the row, `SET` the entry.
  Two identical sends could both miss the cache. The second `create` hit
  `@@unique([projectId, idempotencyKey])` and, with nothing catching `P2002`, returned a 500. The
  24h-expiry bug recorded on 2026-10-27 is the same failure, reached by time instead of overlap.
- **Rate limiters** (`RateLimitGuard`, `IpRateLimitGuard`, `EmailRateLimitGuard`): `get` the count,
  compare, `set` count + 1. Overlapping requests all read the same count, so the limit lost updates.
- **Login lockout**: the guard read `authfail:{ip}`, and `AuthService` incremented it only after the
  password check failed. A parallel burst all read 9 and all got through.
- **Signup and template create**: `findUnique` then `create`, so concurrent duplicates got 500s
  where they should have got 409s.

**Measured before the fix**, with new e2e tests that fire real parallel HTTP requests at real
Postgres and Redis: 14 of 20 identical sends got 500; 9 of 10 identical template creates got 500;
120 of 120 requests passed a 100/min limit; 15 of 15 parallel wrong logins reached the password
check against a lockout of 10. After the fix: all 202 with one row; one 201 and nine 409; 100/20;
10/5. All five tests fail on the old code and pass on the new, and they passed in four runs in a row.

**The fix: let the shared store make the decision in one step.**
- Dedup: the unique index *is* the lock. Catch `P2002` (`common/prisma-errors.ts`), look up the
  row by `(projectId, idempotencyKey)`, return it as `duplicate: true`, refill the cache. Only the
  request whose insert succeeded enqueues, so a key can never deliver twice. The Redis entry stays
  as a fast path only. Chosen over a Redis `SET NX` reservation, which would add a second lock
  that could disagree with the database (for example, a reservation left behind by a crash).
- Counters: one Lua script, `INCR` then `PEXPIRE` (`common/redis/atomic-counter.ts`). Redis runs a
  script as one indivisible step, and `INCR` hands every caller a distinct number. The guards now
  increment first, then compare. They moved from `cache-manager` to the raw ioredis client, because
  `cache-manager` has no increment.
- Lockout: the guard counts the attempt before the password check, and a success deletes the key.
  The count now means "attempts since the last success". One visible change: a login that fails
  DTO validation now counts too, since the guard runs before the pipe.
- Signup and template create: catch `P2002` and return the 409 the earlier check would have.

**Why it went unnoticed for months.**
1. *Node hid the cheap version.* One process runs one callback at a time, so a race needs two
   requests to interleave at an `await`. Under light, mostly sequential traffic that almost never
   happens, so nothing ever showed up in local use or in the demo.
2. *Every test was sequential.* The unit tests mocked the cache and checked call arguments
   ("`set` was called with 43"), which describes the read-then-write rather than testing it. The
   e2e suite sent one request at a time. No test ever had two requests in flight together, the
   one condition these bugs need.
3. *The fast path looked like the guard.* "Check Redis, then insert" reads like dedup is handled. The
   permanent unique index, the thing actually enforcing it, had no error handling because it was
   never meant to fire.
4. *It was found and recorded, not fixed.* The 24h case was reproduced on 2026-10-27 and worked
   around in the MCP adapter (date in the derived key, a caveat in the error text), because the API
   change was out of that task's scope. The 2026-11-07 portfolio audit flagged both the dedup and
   rate-limiter races. Each time it was written down and left for later.
5. *Running more than one API instance makes all of these routine*, because overlap is then true
   parallelism, not a lucky interleaving at an `await`. Fixed in the store itself, so it holds for
   any number of instances.

**Rule going forward:** a read followed by a write to shared state is a lock only if the store does
both in one operation (a unique index, `INCR`, a conditional update, a transaction). Any new guard
or create path gets a parallel e2e test, not just a sequential one.

**Still open:** the fixed-window boundary burst (`security-audit.md` #11) is unchanged. A send whose
row was created but whose enqueue then failed still answers `duplicate: true` to a retry, so that
notification is never queued. That needs a status-aware retry or an outbox and is left for its own pass.

## 2026-11-15 — Neon's compute quota ran out: the digest scheduler never let Postgres sleep

**What happened.** Neon's console reported 100.15 of 100 free CU-hours used for November by the
15th — "You've used all of your monthly compute allowance." Until the reset, every database call
from the API fails. This is the item the 2026-10-01 entry left open ("Neon compute hours have never
been checked. The same always-on pattern that metered Redis commands also meters Neon compute").

**Why.** Neon's free plan suspends compute after **5 minutes with no queries**. Two things queried
on a timer:

1. `DigestSchedulerService` was an `@Interval(DIGEST_INTERVAL_SECONDS)` running a
   `pendingDigestItem.groupBy` every **300s** — exactly the suspend threshold — whether or not
   anything was pending. On its own this kept the database awake permanently.
2. The UptimeRobot keep-alive hit `GET /v1/status` every 10 minutes, which runs `SELECT 1`. It also
   keeps the Render instance awake, which is what let (1) tick around the clock instead of only
   while the service was in use.

Always-on at Neon's minimum 0.25 CU is 6 CU-hours/day, so 100 CU-hours lasts ~16-17 days; cold
starts and real traffic briefly scaling above 0.25 CU bring that in a little. The arithmetic
matches running out on the 15th, and it would have recurred every month.

**Fix: digests are scheduled by events, not discovered by polling.** When `NotificationWorker`
writes a `PendingDigestItem`, it calls `DigestSchedulerService.schedule()`, which adds one delayed
`PROCESS_DIGEST` job for that (project, user, type, channel) group, firing at the end of the
current window. Nothing touches Postgres while the product is idle. Details that matter:

- **The job ID is `digest-<group hash>-<window index>`.** Repeat schedules within a window collapse
  into one job (BullMQ ignores an add whose ID exists). Including the window index matters: with a
  per-group ID alone, an item arriving while that group's job is *running* would be dropped as a
  duplicate and orphaned; with the window in the ID, it lands in the next window's job. The group
  is hashed because BullMQ rejects `:` in custom IDs and `userId`/`type` are caller-supplied.
- **Scheduling happens after `createMany` commits**, so a job can never fire before its rows exist.
  If the Redis add fails, the notification job fails and BullMQ retries it, which can write the
  item twice (one inflated count in the summary). That was preferred over swallowing the error.
- **A sweep at boot** (`onApplicationBootstrap`) schedules every group that still has unprocessed
  rows — covering rows left from the old scheduler at deploy time and groups whose job failed
  permanently. A failure there is logged at `error` and not rethrown: an unreachable database at
  boot (an exhausted quota, for instance) must not stop the API starting.
- **Semantics unchanged**: a summary still goes out at most one interval after the group's first
  deferred item, same as the old tick. `DIGEST_INTERVAL_SECONDS` keeps its meaning (window length).
- **Multi-instance is now safe** as a side effect — the old `@Interval` ticked per process and
  could double-process a batch; deterministic job IDs make a second instance's schedule a no-op.
- `@nestjs/schedule` had no other user, so it and `ScheduleModule.forRoot()` were removed.

**Verified locally** on the real stack with `DIGEST_INTERVAL_SECONDS=20`: three sends deferred to
digest at 16:46:21 UTC produced one "3 new order.shipped updates" summary at 16:46:40 — the window
boundary — even though workers idle with `drainDelay: 300` (a delayed add wakes the blocked worker,
same marker mechanism as the 2026-09-11 entry). With Prisma query logging on, **0 Postgres queries
in 60 seconds of idle** (the old code made one every 20s at that setting). 192 unit (+6) and 19 e2e
tests pass.

**Also changed: UptimeRobot should hit `/health`, not `/v1/status`.** `/health` (v1.5.0) touches
neither Postgres nor Redis and keeps Render awake just as well. This is a setting in UptimeRobot,
not code — `deployment.md` step 7 now says so.

**Lesson, added to `deployment.md`'s gotchas:** on Neon, any timer that queries Postgres with a
period under ~5 minutes keeps the database awake permanently. Before adding anything on a timer,
check whether it touches Postgres, not just Redis.

---

## 2026-11-17 — Live in-app notifications were keyed by userId alone, and leaked across projects

A follow-up security review found that the real-time path — `InAppProvider` publishing to
`notify:{userId}`, `NotificationsGateway` forwarding to `room:{userId}` — never used the
`projectId` the widget JWT already carried. Since `userId` is the customer's own opaque string, any
free signup could mint a token for a common value like `"1"` and receive (or inject into) every
other project's live notifications for that user. Recorded as `security-audit.md` #16, Critical.

**Fix:** both keys now include the project — `notify:{projectId}:{userId}`,
`room:{projectId}:{userId}` — built in one place (`websocket/inapp-channel.ts`) so the publisher and
the gateway can't disagree. `SendPayload` gained `projectId` (the worker was already passing it at
runtime, just untyped). Parsing splits on the first colon after the prefix: `projectId` is a UUID,
so a `userId` containing colons survives intact.

**Deploy consequence, accepted:** a message published by the old build in the seconds around a
deploy uses the unscoped format; the new gateway drops it (logged at `warn`) rather than guess a
room. The notification row and its delivery log are unaffected, but the widget has no history
fetch (it only shows what arrives over the socket), so that push never reaches the bell. Limited to
in-flight sends during the restart. Widget clients need no change; they never see room names.

**Why the earlier audit missed it:** finding #1 described exactly this outcome but framed it as
requiring a leaked `JWT_SECRET`, which read as "the room is safe as long as the token is." The
token was fine; the room it unlocked was shared. Proven live both ways: a two-account script with
the same `userId` showed each socket receiving both projects' notifications on the old code, and
only its own after the fix.

