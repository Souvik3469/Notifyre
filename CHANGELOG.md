# Changelog

All notable changes to `@notifyre/api` and `@notifyre/dashboard` are documented here. These two
apps are versioned and tagged together (see `docs/decision-log.md` for the rationale) — a change
to either one bumps both and gets one shared tag.

`packages/sdk` is versioned and released independently (npm-published) and is not covered by this
file or by these tags.

## [Unreleased]

### Added
- **Landing page: Quickstart section** — six steps from API key to confirmed delivery (send, embed
  the bell, preferences, templates, delivery status), each with a working, copyable example and
  Node.js/cURL tabs where both apply. Replaces the single code sample, which used a constructor
  that doesn't exist, omitted the required `idempotencyKey`, and passed a `channels` override that
  bypasses user preferences.
- **Landing page: Agents section** — the MCP server (`packages/mcp`), shown as a labelled example
  session.

### Fixed
- **Live in-app notifications are scoped to their project.** The Redis channel and Socket.io room
  were keyed by `userId` alone, and `userId` is the customer's own string, so a widget token for
  `"1"` in one project received every other project's live notifications for `"1"`. Both keys now
  include the project (`notify:{projectId}:{userId}`, `room:{projectId}:{userId}`), and a token
  without a `projectId` is rejected. Widget clients need no change.
- **Duplicate sends no longer return 500.** Two identical `POST /v1/notifications` at the same
  moment both missed the Redis dedup entry, and every one after the first hit the database's unique
  constraint and got `500 INTERNAL_ERROR`. The same happened, permanently, to any key replayed after
  its 24h cache entry expired. The unique constraint violation is now caught and the original
  notification returned as `duplicate: true`. Signup and template create had the same
  check-then-create gap and now answer `409`, not `500`.
- **Rate limits and the login lockout hold under parallel requests.** Every counter read the count
  and wrote it back as a separate step, so overlapping requests all saw the same number: 120
  parallel requests all passed the 100/min limit, and 15 parallel wrong-password logins all reached
  the password check. Counters now increment atomically in Redis, and the lockout counts the attempt
  before the password check.
- **MCP:** the explicit-`idempotencyKey` "rejected after 24 hours" caveat is gone from
  `send_notification`'s errors and description, since the API no longer does that.

- **Digests no longer keep the database awake.** The digest scheduler queried Postgres every 5
  minutes even with nothing pending, which is exactly Neon's scale-to-zero threshold, so the
  database never slept and the free plan's monthly compute ran out by the 15th. Deferring a
  notification to a digest now schedules one delayed job for that user, type and channel, firing
  at the end of the current window, plus a one-off sweep at startup for leftover items. An idle
  API makes no database queries. Delivery timing is unchanged, and running more than one API
  instance no longer risks processing a digest twice. Removed the `@nestjs/schedule` dependency.
- **SDK and widget default to the live API.** Both defaulted to `api.notifyre.dev`, which never
  existed, so a client created without an explicit `baseUrl`/`wsUrl` failed with a DNS error. Now
  `https://notifyre-api.onrender.com`. The widget bundle served from the dashboard was rebuilt.

## [1.5.0] - 2026-11-01

### Added
- **Deployed-build identity.** New `GET /health` (public, unauthenticated) reports the running
  API's `version`, git `commit`, `startedAt` and `uptimeSeconds`; `GET /v1/status` now carries the
  same block under `build`. The dashboard bakes its own version and commit into the bundle at
  build time, renders both builds at the foot of `/status`, and exposes them on
  `window.__NOTIFYRE_BUILD__` for a console check from any page.
  The **commit** is the load-bearing field, not the version: `package.json` only moves on a
  deliberate bump, so a push that changes code but not the version previously left no trace
  anywhere observable — confirming a deploy meant diffing asset hashes by hand. Render injects
  `RENDER_GIT_COMMIT` and Vercel injects `VERCEL_GIT_COMMIT_SHA`, so both halves can now report
  the SHA actually serving. Uptime corroborates it, resetting to ~0 on each redeploy.
- `/health` deliberately touches **neither Postgres nor Redis**. Platform health checks poll on a
  short interval and every Redis command is metered on the Upstash free tier (see the v1.4.5 and
  v1.4.6 entries for what that costs when it goes wrong), so a dependency check on the probe route
  would burn quota continuously for no diagnostic gain. `/v1/status` remains the dependency check.

### Changed
- **Dashboard UI redesign** (PRs #4, #5): new design tokens and type scale behind a WCAG contrast
  gate, UI primitives rebuilt on that token system, a rebuilt landing page (new nav, animated
  fan-out hero, pipeline band, annotated delivery schematic), hand-finished analytics and
  notifications screens, and a sidebar shell with page headers, empty states and loading
  skeletons. Accessibility pass on the shell: inert closed drawer, Escape to close, focus restore,
  and a distinct filtered-empty state.
- Swagger's version string reads from `apps/api/package.json` instead of a hardcoded `'1.4.6'`
  that had to be remembered and updated separately — one source of truth, and the drift it
  invited is now structurally impossible.

### Fixed
- Dashboard tests crashed under Node 25 with `localStorage.getItem is not a function`. Node 25
  ships a global `localStorage` that shadows jsdom's implementation but is inert without
  `--localstorage-file`. The test setup now installs a working in-memory stub when it finds a
  global that isn't usable.

### Note
- `packages/mcp` (the MCP server, eight agent tools) shipped during this window but is versioned
  independently of `@notifyre/api` and `@notifyre/dashboard` and is not covered by this tag. See
  `docs/mcp.md` and the 2026-10-27 entry in `docs/decision-log.md`.

## [1.4.6] - 2026-09-20

### Fixed
- **Production outage (service suspended 2026-09-18).** When Upstash hit its command quota and
  began replying `ERR max requests limit exceeded`, the BullMQ workers retried **with no delay at
  all**, spinning at ~768 errors/second and pushing ~900 MB/hour of outbound traffic. That burned
  Render's entire 5 GB monthly bandwidth allowance (36.75 GB used) and got `notifyre-api`
  suspended — with zero user traffic involved. Root cause: BullMQ's `retryIfFailed` applies its
  15s backoff only to *connection* errors; a quota `ReplyError` arrives on a perfectly healthy
  socket and takes the no-delay path instead.
- New `workers/worker-circuit-breaker.ts` bounds it: 20+ worker errors in 10s pauses that worker
  (locally — `pause(true)` issues no Redis commands), resuming on an exponential backoff (30s →
  5 min cap) and resetting after 60s of quiet. Verified against a reproduction (a Redis ACL user
  denied `evalsha`, which fails exactly the same way): **768 errors/sec → 0.03/sec, ~23,000×**.
  Healthy operation is untouched — jobs still deliver in 0.04-0.33s and the breaker never trips.
- Worker polling tightened further: `drainDelay` 120s → **300s**, `stalledInterval` 5min →
  **15min**. Measured idle cost **3.9 commands/min ≈ 167k/month** (was ~487k at the v1.4.5
  settings, i.e. 97% of the free tier — too close to the line, and exceeding it is what started
  this incident).

### Changed
- ⚠️ Corrects a figure published in v1.4.5: idle cost at those settings was **~487k/month**, not
  the ~346k claimed. The original measurement window was too short to include the 5-minute
  stalled-job scan.

## [1.4.5] - 2026-09-11

### Fixed
- Idle BullMQ workers were burning ~9.5M Redis commands/month against Upstash's 500k free tier —
  with two users and no real traffic. BullMQ's stock `drainDelay: 5` makes an idle worker re-poll
  every 5 seconds (~8.5 Redis commands per cycle), `stalledInterval: 30000` adds a scan twice a
  minute, and this app runs two workers (notification + digest) in one always-on service:
  **220 commands/minute measured at complete idle**. Raised both knobs in the new
  `apps/api/src/workers/worker-tuning.ts` (`drainDelay: 120`, `stalledInterval: 300_000`),
  re-measured at **8.0 commands/minute** (~346k/month) — a 27× reduction.
- No job-latency cost, verified rather than assumed: enqueueing writes the queue's marker key,
  which wakes a blocked worker immediately. Measured end-to-end (enqueue → `delivered`) with the
  worker deliberately idle-blocked for 120s: 0.20s and 0.32s.

## [1.4.4] - 2026-09-08

### Fixed
- Clicking "New" in the nav's project switcher overflowed the header off the right edge of the
  screen. The create form rendered inline, as a sibling of the project `<select>`, so opening it
  grew the nav's utility group by a full-width input plus two buttons (plus an error message, on
  failure) — more than the header row had room for. It's an anchored popover now (same pattern as
  the profile menu), so the header's own width no longer changes with this component's state.
  Closes on Escape or an outside click, and clears any previous error when reopened.

## [1.4.3] - 2026-08-31

### Added
- Server-side logging for every Google OAuth failure path (`auth.service.ts`'s
  `handleGoogleCallback`, `auth.controller.ts`'s catch-all). Previously every failure — invalid
  CSRF state, a rejected token exchange, a failed userinfo fetch, an unverified email, or a
  genuinely unexpected error — was caught and turned straight into a redirect with **zero**
  server-side trace; a real production failure (a wrong `GOOGLE_CLIENT_SECRET`) was undiagnosable
  from Render's logs alone until this was added. Token-exchange/userinfo failures log Google's own
  standard `{error, error_description}` response body plus the configured `redirect_uri` — safe to
  log verbatim (never our client secret or a real access token), and exactly the detail needed to
  tell a redirect-URI mismatch apart from a bad client secret apart from an expired auth code.

## [1.4.2] - 2026-08-31

### Fixed
- `layout.tsx`'s nav header used `justify-between` to pin the utility group (Status, project
  switcher, theme toggle, profile menu) to the right edge — which meant the gap between
  "Settings" (last nav link) and "Status" could shrink to nothing at narrower viewport widths.
  Now the row guarantees a minimum gap (`gap-8` on the row, `ml-auto` on the utility group instead
  of `justify-between`), so the two groups never visually run together.

## [1.4.1] - 2026-08-31

### Fixed
- After a successful Google login, the browser was redirected to the bare dashboard root (`/`) —
  which, since v1.4.0, always renders the public landing page (with its own "Log in"/"Get
  started" CTAs), even for an already-authenticated visitor. A fresh login looked like it hadn't
  taken effect. Now redirects straight to `/notifications`, matching the email/password login
  flow's own post-login navigation.
- Closed the same failure mode everywhere else it could recur: the landing page's nav, hero, and
  final CTA now check real auth state and show "Go to dashboard" (linking into the app) instead of
  "Log in"/"Get started" when a session already exists; visiting `/login` directly while already
  logged in now redirects to `/notifications` instead of showing the form again.

### Added
- `apps/api/src/modules/auth/auth.controller.spec.ts` — this codebase's first controller-level
  unit test, added because the Google OAuth routes contain real branching logic (three distinct
  redirect targets) that a wrong-redirect bug had already shipped through undetected once.

## [1.4.0] - 2026-08-30

### Added
- A profile menu in the dashboard's nav header, replacing a plain "Log out" text button — an
  avatar (initials from the user's name/email) that opens to reveal name, email, and "Log out",
  so a successful login is visible at a glance rather than only inferable from the login form's
  absence.

### Changed
- Clicking the "Notifyre" wordmark in the nav now links to `/`, and `/` renders the public landing
  page unconditionally, even for a logged-in visitor. Previously a logged-in visit to `/`
  auto-redirected to `/notifications` — a deliberate reversal, not a regression, so the logo
  actually shows the landing page instead of bouncing back into the app.

## [1.3.1] - 2026-08-30

### Fixed
- The first real Google login attempt 400'd with `VALIDATION_ERROR` — Google's actual OAuth
  callback carries extra query params (`iss`, `scope`, `authuser`, `prompt`) beyond
  `code`/`state`/`error`, which the global `ValidationPipe`'s `forbidNonWhitelisted: true` rejected
  outright. `GET /v1/auth/google/callback` now reads `code`/`state`/`error` as three separate
  `@Query('code')`/`@Query('state')`/`@Query('error')` params (plain `string | undefined`, not a
  whole-object DTO) — a primitive-typed query param skips class-validator entirely, global pipe
  included, so nothing whitelist-checks this one third-party-controlled query string.
  `forbidNonWhitelisted` stays `true` everywhere else. (An initial attempt at this fix used a
  method-level `@UsePipes` override, which looked right in a code review but didn't actually work —
  Nest composes pipes rather than letting a route-level one replace the global one — see
  `docs/decision-log.md`'s "correction" entry.)

## [1.3.0] - 2026-08-30

### Added
- Google OAuth login — "Continue with Google" on the dashboard's `/login` page. Hand-rolled
  redirect flow (`GET /v1/auth/google` → Google consent → `GET /v1/auth/google/callback`), no
  OAuth library, matching this codebase's existing auth philosophy. Auto-links to an existing
  account by email (Google has already verified it) or creates one. Optional — unset
  `GOOGLE_CLIENT_ID`/`SECRET`/`CALLBACK_URL` degrades to a friendly redirect instead of failing to
  boot.

## [1.2.1] - 2026-08-30

### Fixed
- The new `/` landing page immediately bounced every logged-out visitor to `/login` instead of
  showing the page. Root cause: `api-client.ts`'s response interceptor force-redirected on *any*
  401, including the expected 401 from `/auth/me` when checking auth state on a public page. The
  same bug had applied to `/status` the whole time, just never exercised by a genuinely fresh,
  cookie-free visit before now. 401s from `/auth/me` no longer trigger the redirect; other 401s
  (an actually-expired session) still do.

## [1.2.0] - 2026-08-30

### Added
- A public marketing landing page at `/` (hero, code snippet, feature grid, how-it-works, final
  CTA) — previously `/` redirected straight to `/login` with no public-facing page at all.
  Logged-in visitors are still redirected to `/notifications` as before; only logged-out visitors
  now see the new page.

## [1.1.2] - 2026-08-26

### Fixed
- `apps/api` now reads the platform-injected `PORT` env var before falling back to `API_PORT` —
  Render (and similar platforms) require the app to bind to the port they assign via `PORT`, which
  `main.ts` previously never read at all. Found while writing `docs/deployment.md`.

### Added
- `docs/deployment.md` — the actual production deployment runbook (Render + Neon + Upstash +
  Vercel, no custom domain).

## [1.1.1] - 2026-08-26

### Fixed
- `apps/api` now sets `trust proxy` in production — without it, `req.ip` would have resolved to
  the reverse proxy's own address for every request once deployed, collapsing per-IP rate limits
  into one shared bucket for every real client.
- The session cookie's `SameSite`/`Secure` attributes are now environment-conditional instead of a
  fixed `SameSite=Lax` — production uses `SameSite=None`/`Secure` since `apps/dashboard` and
  `apps/api` deploy to unrelated free-tier domains with no shared root domain. See
  `docs/decision-log.md`'s 2026-08-26 entry for the CSRF-posture tradeoff this implies.

## [1.1.0] - 2026-08-24

### Added
- Dashboard dark mode, switchable in the nav header and persisted across reloads, plus a shared
  `components/ui/` kit (Button, Input/Textarea, Select, Table, Card, Badge) that every route now
  builds on instead of duplicating inline Tailwind classes. Purely additive — no API changes,
  which is why this bump is dashboard-only in substance but still moves `@notifyre/api` in
  lockstep per the versioning convention above.

## [1.0.0] - 2026-08-24

First tagged release. Covers everything built through Phase 3 (Polish & Hardening):

### Added
- Core notification engine: send/list/get, dedup, scheduled sends, Bull-queued delivery to
  email and in-app channels, full delivery-state logging.
- Real-time in-app bell widget (embeddable `<script>` tag) with WebSocket delivery and an
  embeddable preference center.
- Preference-aware routing, including per-rule instant vs. digest frequency and digest batching.
- Delivery analytics (overview + timeseries).
- Notification templates with variable substitution and HTML sanitization.
- Project + API key management.
- Dashboard control plane (notifications, templates, preferences, analytics, settings) with
  real email/password auth, sessions, and a multi-project switcher.
- Public system status page.
- Node.js SDK covering the full API surface.
