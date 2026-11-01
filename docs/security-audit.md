# Security Audit — Attacker's-Eye View

**Date:** 2026-08-21
**Scope:** Full app — `apps/api`, `apps/dashboard`, `apps/widget`, `packages/sdk`, `packages/database`.
**Method:** Adversarial code review — every finding below was verified against the actual current
source (or a live command run against it), not inferred from documentation. Where a hypothesis was
checked and ruled out (e.g. `actionUrl` SSRF), it's not listed — this doc only contains things that
are real, right now.

**Status:** Triaged 2026-11-01, ahead of making the repository public. Every Critical and High
finding is now addressed except #4, which is partially addressed and explained below rather than
quietly closed. The Medium and Low tiers are still open and carry no fix. Each finding below is
marked with its current state. Ordered most → least severe within each tier.

---

## How to read this

Each finding has: what an attacker could actually do, the exact file/line it lives in, and a
one-line fix direction. Severity is about **real-world impact and ease of exploitation**, not just
"is this technically imperfect."

---

## 🔴 Critical

### 1. The literal placeholder secrets are what's currently loaded
**Status: FIXED (2026-11-01)** — `config/secret-strength.ts`, wired into the boot validator.
Production refuses to start if any of the three secrets is the published placeholder or is shorter
than 32 characters, naming the offending variable and printing the `openssl rand -hex 32` fix.
Outside production it warns loudly and boots, so a fresh clone still runs `npm run dev` without
ceremony — a placeholder on localhost is harmless, and for a public repo that friction would buy
no safety. Verified against the compiled build in both modes.

**Where:** the deployment's own `.env` / platform environment variables (gitignored locally)
```
API_KEY_SECRET=change_me_32_chars_minimum
JWT_SECRET=change_me_32_chars_minimum
SESSION_SECRET=change_me_32_chars_minimum
```
**Attacker's move:** These exact strings are printed verbatim in `.env.example`, which **is**
committed to git and publicly visible in the repo. `JWT_SECRET` signs every widget token
(`WidgetService.mintToken`) — anyone who knows the secret can mint a JWT for **any `userId` in any
`projectId`** and connect to that user's WebSocket room, reading their live in-app notifications in
real time. `SESSION_SECRET` signs the session cookie — knowing it doesn't forge a session by itself
(the token is still a random 256-bit value looked up in Redis), but it does let an attacker craft a
cookie that *passes* `cookie-parser`'s signature check for an arbitrary guessed/leaked token, which
matters if a real token ever leaks through a different channel (logs, referrer headers, etc.) —
normally a signed cookie is supposed to add a layer the leaked-token attack alone doesn't get you.
**This is only dangerous if these placeholders ever ship to a real deployment unchanged** — but
that's exactly the kind of mistake a rushed "get it live" deploy makes, and nothing in the codebase
currently *prevents* booting with these values (the boot validator only checks the vars are
non-empty strings, not that they're not the documented example text).
**Fix direction:** Before any real deployment, generate fresh high-entropy secrets for all three
(`openssl rand -hex 32`), and add a boot-time check that rejects the known placeholder value
outright — fail loud, not silent.

---

## 🟠 High

### 2. Two dependencies with known, unpatched CVEs are in the tree right now
**Status: FIXED (2026-11-01)**, and the tree had drifted well past what is recorded below — 22
findings including one critical by the time it was re-run. `react-router-dom` 7.2.0 → 7.18.5
clears all 10 advisories; `proxy-addr`'s critical is gone; `sanitize-html` ~2.16.0 → ^2.18.1, which
by then covered three distinct `javascript:`-URI injection paths, not the single one described
below. Deliberately left: `zod` 3 → 4 (a breaking major across every dashboard form, for a
memory-exhaustion advisory whose only victim in a client-side validator is the attacker's own tab)
and build-time transitives via prisma/eslint/vite that never reach a browser or the running server.
`multer` 2.4.0 is pinned exactly by `@nestjs/platform-express` 11 and will not take an npm
override; the app registers no file-upload route, so nothing calls it.

**Verified via:** `npm audit --omit=dev` (run just now)
```
14 vulnerabilities (1 moderate, 13 high)
```
- **`react-router-dom` (dashboard)** — 10 advisories, several high-severity: arbitrary constructor
  invocation via deserialization (RCE-adjacent), DoS via unbounded path expansion, CSRF via
  PUT/PATCH/DELETE document requests, open redirect via backslash paths, missing protocol
  validation (XSS). This is the router the entire dashboard SPA runs on.
- **`sanitize-html`** (`~2.16.0`, api) — moderate: *"incomplete URI scheme validation... allows
  `javascript:` URIs through `action`, `formaction`, `data`, `poster`, and `background`
  attributes."* This is the exact library `email.provider.ts`'s `sanitizeEmailHtml()` uses as the
  second, supposedly-authoritative layer of the email XSS defense — a known bypass in *this specific
  library* directly weakens that defense, independent of how well the allowlist config around it is
  written.
**Attacker's move:** For sanitize-html specifically — craft a template or raw `data.emailHtml`
payload using one of the affected attributes to smuggle a `javascript:` URI past sanitization into
an outbound email, potentially executing in a recipient's mail client that renders it. For
react-router — several of these require specific attack setups (e.g. SSR-only issues may not all
apply to this client-rendered SPA), but the CSRF and open-redirect ones are live risks for any React
Router app serving untrusted navigation.
**Fix direction:** `npm audit fix` handles most of these automatically; `sanitize-html` needs
`npm audit fix --force` (bumps outside the declared semver range to `2.17.5` — needs a quick
regression check against the template-sanitization tests afterward, since it's a security-critical
path).

### 3. "Test mode" keys are not actually sandboxed — they send real email
**Status: FIXED (2026-11-01)** — `SendPayload` now carries the owning project's `mode` (already
loaded by the worker, so no extra query), and `EmailProvider.send` returns a sandboxed result
instead of calling Resend when it is `test`. Validation still runs first, so a test-mode send fails
on exactly the input a live one would reject — suppressing the send must not become a way to skip
validation. The in-app channel is untouched: it reaches no external recipient and carries no abuse
value.

**Where:** `apps/api/src/modules/projects/projects.service.ts` (mode is set once, at project
creation, and never read again anywhere in the send pipeline), `apps/api/src/providers/email.provider.ts`
(no mode check before calling Resend).
**Attacker's move:** Sign up (free, no email verification, no CAPTCHA) → `POST /v1/projects` →
receive a `nfy_test_...` key in the same response → immediately `POST /v1/notifications` with
`channel: email` and `data.email` set to any real address. The key's "test" label is purely a
prefix/display convention — nothing in the pipeline checks `project.mode` before actually calling
Resend, so it sends **real email to a real inbox** exactly like a "live" key would. Combined with
100 req/min per project and no per-account send-volume anomaly detection, this is a low-cost,
easily-automated spam/phishing relay running on Notifyre's own Resend billing account and shared
sender domain — a successful abuse run would also risk getting that shared sender domain blacklisted,
degrading deliverability for every legitimate customer at once.
**Fix direction:** Either make `mode: 'test'` genuinely sandboxed (log the "send" instead of calling
Resend, or route through a Resend test/sandbox mode if one exists), or require a manual "promote to
live" step with basic verification (confirmed email, maybe a short cooldown) before any key can
trigger real external sends — matches how most real email/SMS platforms actually gate this.

### 4. Email enumeration via signup
**Status: PARTIALLY ADDRESSED (2026-11-01) — the enumeration itself is still open.** A new
`EmailRateLimitGuard` buckets signup and login by the email address in the body, independent of
source IP, which closes distributed credential-stuffing against a single account: an attacker
cannot spread the cost of attacking one user across a proxy pool.

It does **not** fix enumeration, and the fix direction below is wrong on this point. Building a
list costs **one request per address**, so no per-address limit can catch it. The only real fix is
for signup to stop distinguishing a taken address from a free one, and this app logs you straight
in on signup — returning an identical response either way means returning no session, which breaks
that flow. That is a product decision about the signup experience, not a guard, so it is recorded
here as a known, accepted exposure rather than papered over.

**Where:** `apps/api/src/modules/auth/auth.service.ts:35`
```ts
const existing = await prisma.user.findUnique({ where: { email: dto.email } });
if (existing) throw new DuplicateError('An account with this email already exists');
```
**Attacker's move:** `POST /v1/auth/signup` with a guessed email returns a distinct, identifiable
409 if that email already has an account, vs. 201 if it doesn't. This lets an attacker cheaply build
a list of confirmed Notifyre users from a candidate email list — useful for targeted phishing or
credential-stuffing (try the same leaked password against every confirmed account). Notably, `login`
was built *correctly* here (`InvalidCredentialsError`'s message is deliberately identical regardless
of which field was wrong) — signup just wasn't given the same treatment.
**Fix direction:** Two real options: (a) respond identically either way and send a "someone tried to
sign up with your email" notice to the existing account instead of a 409, or (b) accept the UX cost
and keep the 409 but rate-limit much harder per-email (not just per-IP) to make list-building slow
enough to be impractical. (a) is the stronger fix.

### 5. No security-headers middleware at all
**Status: FIXED (2026-11-01)** — `common/security-headers.ts` applies helmet: CSP, nosniff,
frame protection and HSTS. `/docs` gets a relaxed script/style policy so Swagger UI can render its
own inline assets, still with `frame-ancestors 'none'`. The two policies are dispatched
exclusively rather than layered, because helmet writes the same header names in both and a global
instance registered after a scoped one silently overwrites the exception. `crossOriginResourcePolicy`
is widened to cross-origin since the dashboard is served from a different origin than the API.

**Verified via:** `main.ts` has no `helmet` (or equivalent) call; `helmet` isn't in `apps/api/package.json`.
**Attacker's move:** No `Content-Security-Policy`, no `X-Content-Type-Options: nosniff`, no
`X-Frame-Options`/`frame-ancestors`, no `Strict-Transport-Security`. This doesn't hand an attacker a
specific exploit by itself, but it removes an entire layer of defense-in-depth against exactly the
kind of things already flagged above (a CSP would meaningfully blunt the sanitize-html gap; the
Swagger docs page at `/docs` and any HTML error pages are unnecessarily clickjackable without
`X-Frame-Options`).
**Fix direction:** `npm install helmet` in `apps/api`, `app.use(helmet())` in `main.ts` before the
other middleware, then tune the CSP directives once (the Swagger UI needs a slightly relaxed CSP to
render its own inline scripts — budget a few minutes for that).

---

## 🟡 Medium

### 6. No enforced request-body size limit, despite it being a documented rule
**Where:** `.claude/security/guidelines.md` states *"Max payload sizes on all endpoints — default
1MB, notification endpoint 100KB"* — but `main.ts` has **no** `app.use(json({limit: ...}))` or
equivalent, and `SendNotificationDto.data` is validated only with `@IsObject()` (no size or nesting
depth cap).
**Attacker's move:** Send a `POST /v1/notifications` with a `data` object containing a very large or
deeply-nested structure. The app currently relies entirely on whatever the framework's default body
parser limit happens to be (this can change silently across dependency updates, since it's never
been pinned in this app's own config) — worth confirming exactly what that default is today rather
than assuming it matches the documented 100KB figure.
**Fix direction:** Explicit `app.use(json({ limit: '1mb' }))` globally, and a stricter limit
middleware scoped to just the notifications route if the framework makes that easy; consider a
practical max depth/key-count check on `data` itself.

### 7. API-key revocation has a real ~5-minute blind spot
**Where:** `apps/api/src/common/guards/api-key.guard.ts` — `revokedAt` is only checked on a cache
**miss**; a resolved project is cached for 5 minutes keyed by key hash.
**Attacker's move:** Not attacker-initiated, but a real incident-response gap: if a key is
compromised and the owner revokes it, any request that hits a warm cache entry for that key
continues to authenticate successfully for up to 5 minutes after revocation. In an active-abuse
scenario, "revoke the key" doesn't mean "immediately locked out."
**Fix direction:** On revoke, proactively `cache.del('auth:apikey:' + keyHash)` in
`ProjectsService.revokeApiKey` instead of waiting for the TTL — cheap, closes the gap completely.

### 8. No CAPTCHA or proof-of-work on signup
**Where:** `POST /v1/auth/signup` — only `IpRateLimitGuard` (10 req/15min/IP) stands between an
attacker and unlimited account creation.
**Attacker's move:** Distribute signups across a botnet/residential-proxy pool (trivially available)
and the per-IP limit does nothing — this directly compounds finding #3 (free real-sending accounts
at scale) and #4 (a large enumeration list becomes cheap to build from many source IPs).
**Fix direction:** hCaptcha/Turnstile on the signup form is the standard, low-effort fix; combine
with #3's fix (sandboxed test mode) to remove the actual incentive to automate this at all.

### 9. `GET /v1/status` has zero rate limiting
**Where:** `apps/api/src/modules/status/status.controller.ts` — deliberately no auth (correct, it's
meant to be publicly readable), but also **no guard of any kind**, unlike every other route in the
app.
**Attacker's move:** Hammer this endpoint with unlimited concurrent requests — each one triggers a
real `SELECT 1` against Postgres and a real `PING` against Redis, adding load to shared
infrastructure for free, with no throttle at all.
**Fix direction:** Add `IpRateLimitGuard` (or a looser dedicated limiter) here — being public doesn't
mean it needs to be unthrottled; a status page checked every few seconds by a monitoring tool never
approaches even a generous limit.

### 10. Widget WebSocket auth failures leave zero trace
**Where:** `apps/api/src/websocket/notifications.gateway.ts`, `handleConnection` — a bare
`try/catch` around JWT verification swallows the actual error before disconnecting the socket.
**Attacker's move:** An attacker probing/brute-forcing widget tokens, or exploiting finding #1's
`JWT_SECRET` exposure to mint forged tokens, would generate connection attempts that are silently
rejected with **no server-side log line indicating why** — no signature-mismatch count, no
expired-token count, nothing to alert on. This doesn't enable an attack by itself, but it removes the
detection signal that would otherwise catch one in progress.
**Fix direction:** Log the rejection reason (not the token itself) at `warn` level — `logger.warn('widget auth rejected: ' + err.name)` is enough to make this visible in aggregate without leaking anything sensitive.

---

## 🟢 Low

### 11. Rate limiters are fixed-window, not sliding-window
**Where:** `rate-limit.guard.ts`, `ip-rate-limit.guard.ts` — bucketed by
`Math.floor(Date.now() / WINDOW_MS)`, despite comments and docs calling this "sliding window."
**Attacker's move:** Send the full 100 (or 10) requests right at the end of one window, then another
full batch immediately as the next window opens — up to ~2× the stated limit lands in a short
straddling burst. Not a severe exploit on its own, but worth knowing precisely if this system's
abuse limits are ever relied on as a hard guarantee.
**Fix direction:** A sliding-window log (Redis sorted set, `ZADD`/`ZREMRANGEBYSCORE`) closes this if
it's ever judged worth the extra Redis cost; for now, low priority given the other findings above.

### 12. `GET /v1/notifications` (list) has no DTO
**Where:** `notifications.controller.ts`'s `findAll` — raw `@Query()` params, no class-validator DTO,
a documented deviation from `coding.md`'s own rule.
**Attacker's move:** Not independently exploitable (Prisma parameterizes every query regardless of
what garbage a `status`/`type` string contains), but it's a hygiene gap: a query param arriving as an
unexpected shape (Express's query parser turns `?status[x]=y` into a nested object, not a string)
hits Prisma with a type it doesn't expect — worth confirming this fails cleanly (400) rather than
with an unhandled 500 leaking anything about internal query structure in an error message.
**Fix direction:** Add the missing `ListNotificationsDto` — small effort, closes a real (if minor)
gap between documented and actual practice.

### 13. No `trust proxy` configuration — IP-based rate limits will silently break behind any reverse proxy
⚠️ **Fixed 2026-08-24**, while writing the production deployment guide: `main.ts` now calls
`app.set('trust proxy', 1)` when `NODE_ENV=production` (⚠️ 2026-08-27: retyped
`NestFactory.create<NestExpressApplication>(AppModule)` so `app.set()` is directly, safely typed —
the original `app.getHttpAdapter().getInstance().set(...)` called `.set()` on an `any`-typed value
and failed CI lint; same runtime behavior, just properly typed now) — a specific one-hop count
(Render, the platform finalized 2026-08-26 — see `system-design.md`'s Deployment Architecture
section — sits behind exactly one edge proxy), never bare `true`. Verify this against
the actual deployed proxy chain the first time a real deployment exists (a forged
`X-Forwarded-For` test, per the Fix direction below, still hasn't been run against a live instance).

**Where:** `apps/api/src/main.ts` — no `app.set('trust proxy', ...)` anywhere; confirmed no
`Dockerfile` or deployment config exists in the repo yet either, so the real network topology this
will run behind (per `system-design.md`'s Railway/Render plan) isn't decided.
**Attacker's move:** Right now, in local dev, `request.ip` is the real client IP, so
`IpRateLimitGuard`/`AuthRateLimitGuard` work as intended. The moment this app is deployed behind
*any* reverse proxy, load balancer, or CDN — which is the explicit plan — every request arrives from
the proxy's own IP unless Express is told to trust and read the `X-Forwarded-For` header. Two failure
modes, both bad, and which one you get depends on exact proxy config: (a) **under-blocking** — if
`request.ip` resolves to the proxy's IP for everyone, every visitor shares one rate-limit bucket, so
one legitimate burst of traffic (or one deliberate attacker) exhausts the limit for **every user**
behind that proxy simultaneously (a strange, hard-to-diagnose denial-of-service against real users);
or (b) if `trust proxy` is naively enabled without restricting *which* upstream hop is trusted, an
attacker can simply set their own `X-Forwarded-For` header to a fresh IP on every request and bypass
the per-IP limit entirely, unlimited signups/login attempts. This isn't currently exploitable (no
deployment exists yet) but it's a near-certain gap the moment one does, and it's easy to miss because
local dev testing won't reveal it at all — the bug only appears in production, behind the real proxy.
**Fix direction:** When the deployment target is chosen, set `app.set('trust proxy', N)` (a specific
hop count) or a platform-specific trusted-IP list matching that provider's actual proxy chain — never
`true` (which trusts the entire `X-Forwarded-For` chain, including attacker-supplied values). Verify
with a quick curl test carrying a forged `X-Forwarded-For` against the deployed instance before
calling rate limiting "done."

### 14. Password policy is length-only
**Where:** `signup.dto.ts` — `@MinLength(8)`, no complexity rule, no breached-password check.
**Note, not really a finding:** current NIST guidance (SP 800-63B) actually *recommends against*
complexity rules in favor of length + a breach-list check, so this isn't wrong — it's just missing
the second half (checking against a known-breached-password list, e.g. via the k-anonymity
HaveIBeenPwned API) that would make it a genuinely strong policy rather than a merely
reasonable-by-default one. Flagging so it's a documented, deliberate choice rather than an unnoticed gap.

### 15. `GET /v1/auth/google` has no rate limiting at all (⚠️ added 2026-08-30)
**Where:** `auth.controller.ts` — unlike `signup` (`IpRateLimitGuard`), this route has no guard.
**Attacker's move:** each hit writes one Redis key (`oauth:google:state:{state}`, 10-min TTL,
~30 bytes) and issues a redirect — cheap per-request, so flooding it could accumulate many
short-lived keys. Deliberately left unguarded rather than reusing `IpRateLimitGuard`: that guard
shares one counter across every route it's applied to (`ratelimit:ip:{ip}:{windowStart}`, not
scoped by route), and adding it here would silently eat into the *same* budget signup uses —
found the hard way, it broke the e2e suite's own signup tests by exhausting the shared quota
within one CI run. A dedicated, separately-keyed limiter would be the real fix, not reusing this
one. Low severity: the actual account-creation risk lives in the callback, which requires a
Google-issued code (unforgeable at any real volume), not this redirect.
**Fix direction:** if this needs a limiter, it should key on something like
`ratelimit:ip:google:{ip}:{windowStart}` — never share `IpRateLimitGuard`'s existing key with an
unrelated route again.

---

## What's already solid (for calibration — this isn't all bad news)

- **SQL injection surface is clean.** Every query goes through Prisma's parameterized query builder;
  the one raw SQL usage (`analytics.service.ts`'s `date_trunc` timeseries query) uses tagged-template
  `$queryRaw`, never string concatenation.
- **IDOR protections are consistently applied** — nearly every project-scoped lookup (templates,
  notifications, projects) scopes its `where` clause by `projectId`/`ownerId`, not just the resource's
  own ID, and the WebSocket `mark_read` handler uses `updateMany` specifically to no-op rather than
  leak on a spoofed ID.
- **Password vs. API-key hashing is correctly differentiated** — bcrypt (cost 12) for the
  low-entropy, human-chosen secret; fast unsalted SHA-256 for the high-entropy, machine-generated one.
  Getting this backwards is one of the most common auth mistakes and this codebase doesn't make it.
- **Login doesn't leak which field was wrong** (`InvalidCredentialsError`'s message is always
  identical) — signup should be held to the same standard (finding #4).
- **Google OAuth callback never reflects attacker-controllable input back into a redirect**
  (⚠️ added 2026-08-30) — a classic mistake in hand-rolled OAuth callbacks is echoing the raw
  `?error=` query param Google (or a forged request pretending to be Google) sent back straight
  into the next redirect URL, which a crafted value could turn into an open-redirect or reflected
  payload. This one never does — every failure path redirects with one of a small, fixed set of
  controller-owned strings (`google_cancelled`, or a lowercased known `AppException.code`), never
  the raw query value itself. The one-time, Redis-verified CSRF `state` token and the
  `email_verified` check on Google's own profile response are both genuinely enforced, not just
  documented as intent.
- **CSRF is substantially mitigated already**, even without a dedicated CSRF token — though the
  posture changed 2026-08-26. Originally: `SameSite=Lax` blocked the cookie from riding along on
  cross-site POST/PUT/DELETE, *and* CORS's origin allowlist + `credentials: true` independently
  blocked a malicious site from completing a credentialed cross-origin request — two overlapping
  layers. Production now sets `SameSite=None` instead (the dashboard and api deploy to unrelated
  domains, so `Lax` alone doesn't survive the cross-site request — see `decision-log.md`'s
  2026-08-26 entry), which drops one of those two layers. What's left still holds: every
  state-changing route requires `Content-Type: application/json`, which a plain HTML form can't
  send (only the three CORS-safelisted content types can) — so an attacker's page would need
  `fetch`/`XHR` with a JSON body, which triggers a CORS preflight the origin allowlist rejects
  before the browser ever sends the real request. Confirmed no `@Get()` route in this codebase has
  a mutating side effect, so GET-based cross-site requests (which *do* still carry the cookie and
  *aren't* preflighted) have nothing to exploit either. Net effect: still no live CSRF gap, but one
  fewer independent layer than before — worth a dedicated CSRF token if a route ever needs to
  accept a non-JSON content type.
- **Secrets are never logged** — confirmed across the API-key guard, the auth service, and the
  logging guidelines being followed in practice, not just documented.
- **The email-template XSS defense is genuinely two independent layers** (per-value escaping at
  render time, then full-document allowlist sanitization) — finding #2's CVE weakens layer two, but
  doesn't erase layer one, and fixing the dependency closes the gap completely without a design change.
- **All public-facing IDs are UUIDs**, never sequential integers — no row-count/creation-order leakage.

---

## Suggested fix order

Given severity and effort, a reasonable sequence to work through:

1. **#1** (secrets) — must happen before any real deployment regardless of anything else; effort: minutes.
2. **#2** (`npm audit fix` + `--force` for sanitize-html, then re-run the template sanitization tests) — effort: 15–30 min.
3. **#7** (proactive cache invalidation on key revoke) — effort: minutes, closes a real gap cheaply.
4. **#5** (helmet) — effort: 15–30 min including CSP tuning for Swagger.
5. **#3 + #8** (sandboxed test mode + signup CAPTCHA) — the real product-shaping decision in this
   list; worth discussing scope/approach together rather than just patching.
6. **#4** (signup enumeration) — small code change, but the "notify the existing owner" version needs
   an actual email to be wired up.
7. **#13** (trust proxy) — code fix landed 2026-08-24, ahead of a target actually being chosen; now
   that Render is the real 2026-08-26 decision, still must be verified with a real forged
   `X-Forwarded-For` test *before* calling any deployment done — it's invisible in local dev, so the
   code fix alone isn't proof it's correct against Render's actual proxy chain.
8. **#6, #9, #10, #11, #12, #14, #15** — smaller, independent, can be picked off in any order.
