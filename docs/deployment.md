# Production Deployment — Notifyre

Decided 2026-08-26 (see `docs/decision-log.md`'s entry that day for the full reasoning behind each
choice). **Executed and live** — Render (`https://notifyre-api.onrender.com`) and Vercel
(`https://notifyre.vercel.app`) are both serving real traffic. See the status note at the bottom
for exactly what's been confirmed and the one item that hasn't.

**No custom domain.** Every piece below runs on its platform's free subdomain. That's what forced
the `SameSite=None` session-cookie change already shipped in `auth.controller.ts` — see the gotcha
section below before you deploy the dashboard, or login will silently fail.

---

## The stack

| Piece | Platform | Why |
|---|---|---|
| `apps/api` | **Render** (free, dedicated account, kept alive via an external ping) | Needs to be always-on for WebSocket + BullMQ workers — a sleeping instance drops every open socket |
| Postgres | **Neon** (free) | Persistent, doesn't expire like Render's free Postgres does |
| Redis | **Upstash** (free) | Persistent, standard Redis protocol — works with BullMQ/ioredis as-is, independent of whichever platform hosts the api |
| `apps/dashboard` + widget bundle | **Vercel** (free) | Static SPA, no server runtime needed; the widget's `dist/notifyre-widget.js` ships alongside it |

**Use a Render account that runs nothing else.** Render's 750 free instance-hours/month are pooled
per *workspace* (= your account, for an individual plan), shared across every free service in it.
Keeping one service alive 24/7 via pinging already uses ~720-744 of those 750 hours — there's no
room left for a second always-on free service in the same account.

---

## 1. Neon — Postgres

1. Create a project at neon.tech, region **Singapore (`aws-ap-southeast-1`)** — see the region note
   below. Note the connection string it gives you — this is your `DATABASE_URL`.
2. Nothing else to configure yet; migrations run in step 5.

## 2. Upstash — Redis

1. Create a Redis database at upstash.com, region **Singapore (`AWS ap-southeast-1`)**.
2. Copy the **standard Redis connection string** (not the REST API URL — BullMQ/ioredis need the
   real Redis protocol endpoint, `rediss://...`). This is your `REDIS_URL`.
3. Free-tier note: Upstash archives a database after 30 days of *total inactivity* (with warning
   emails first — not a hard delete like Render Postgres). Not a concern once this is actually
   deployed and pinged, since it'll have real ongoing traffic.
4. ⚠️ **The free tier's 500,000 commands/month is the real constraint, and idle BullMQ workers
   will eat it long before users do** — this app blew straight through it with two users and no
   traffic. See the Gotchas entry below before you assume low traffic means low Redis usage.

**Region: pick one and use it everywhere.** Render only offers 4 regions (Oregon, Ohio, Frankfurt,
Singapore) — pick whichever is geographically closest to you/your users, then match Neon and
Upstash to the *same* region (both offer all 4 of Render's options). The api talks to both Postgres
and Redis on nearly every request, so co-locating all three cuts real per-request latency; picking
mismatched regions adds a cross-region hop to every single query. This guide uses Singapore as the
example — swap all three if you're closer to one of the others.

## 3. Render — `apps/api`

1. New Web Service → connect this GitHub repo, region **Singapore** (match Neon/Upstash above —
   see the region note there). **Do not set a Root Directory** — leave it at the repo root, since
   the build needs `npm` workspace commands that only work from there.
2. **Build Command:**
   ```bash
   npm ci --include=dev && npm run build --workspace=@notifyre/types --workspace=@notifyre/database && npm run build --workspace=@notifyre/api
   ```
   `--include=dev` is not optional here — `NODE_ENV=production` (set as an env var below, read by
   the build step too, not just the running app) makes `npm ci` silently skip every
   `devDependency`, including `@nestjs/cli` (which provides the `nest` command `nest build` needs)
   and `typescript`. Without the flag, `npm ci` succeeds, `npm run build` fails with
   `sh: 1: nest: not found`, and it's easy to miss why since the install step itself reported no
   error.
3. **Start Command:**
   ```bash
   npm run start:prod --workspace=@notifyre/api
   ```
4. **Instance type:** Free.
5. **Environment variables** — set every one of these (fresh secrets, never reused from `.env`):

   | Var | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `NODE_ROLE` | `all` (the only value that does anything — see `system-design.md`'s note on why there's no separate worker service) |
   | `DATABASE_URL` | from Neon |
   | `REDIS_URL` | from Upstash |
   | `JWT_SECRET`, `API_KEY_SECRET`, `SESSION_SECRET` | fresh random values each, `openssl rand -hex 32` |
   | `JWT_EXPIRES_IN` | `1h` |
   | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | real Resend key + a verified sending domain (or leave as placeholders if email delivery isn't needed yet — sends will fail on purpose, same as local dev) |
   | `CORS_ORIGINS` | the Vercel production URL from step 4, e.g. `https://notifyre.vercel.app` |
   | `DASHBOARD_URL` | same as above — ⚠️ 2026-08-30: no longer dead config, every Google-login redirect targets this |
   | `DIGEST_INTERVAL_SECONDS` | `300` (or omit) |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | ⚠️ added 2026-08-30, optional — omit entirely to leave Google login showing a friendly "not configured" redirect instead of failing to boot. To enable it: add this exact URL (`https://notifyre-api.onrender.com/v1/auth/google/callback`) as a second Authorized redirect URI on the same Google Cloud OAuth client used for local dev, then set `GOOGLE_CALLBACK_URL` to that production URL here — same Client ID/Secret as local dev, just a different callback URL per environment |

   Do **not** set `PORT` — Render injects it itself, and `main.ts` now reads `process.env.PORT`
   first (fixed 2026-08-26 specifically for this; previously it only read `API_PORT`, which Render
   never sets, so the service wouldn't have bound to the right port).
6. Deploy. Grab the service's `https://notifyre-api.onrender.com` URL once it's live.
7. **Set up the keep-alive ping** — in UptimeRobot (or similar), add an HTTP(S) monitor hitting
   `https://notifyre-api.onrender.com/health` every **10 minutes** (⚠️ **not** `/v1/status` — that
   runs `SELECT 1` against Neon on every ping, see the Neon gotcha below; `/health` touches neither
   Postgres nor Redis) (must stay under Render's
   15-minute idle threshold). This is what keeps the service — and every open WebSocket connection
   on it — from being torn down. Confirm it's actually firing (check the monitor's history) rather
   than assuming; a silently broken monitor means the service sleeps anyway with nothing telling you.

## 4. Vercel — `apps/dashboard` + widget bundle

1. Build the widget once and copy its output into the dashboard's `public/` folder so it ships as a
   static asset alongside the dashboard build, **then commit it** — Vercel's build only runs
   `apps/dashboard`'s own scoped install/build (see Root Directory below), it never builds
   `apps/widget` itself, so the file has to already be in git for Vercel to see it at all:
   ```bash
   npm run build --workspace=@notifyre/widget
   cp apps/widget/dist/notifyre-widget.js apps/dashboard/public/
   git add apps/dashboard/public/notifyre-widget.js && git commit -m "chore: update widget bundle"
   ```
   Re-run this whenever the widget changes — it's not wired into the dashboard's own build script,
   just a manual step before each deploy that includes a widget change. Skipping it doesn't fail the
   build; it 404s at request time instead (`apps/dashboard/public/` only had `favicon.svg` in it the
   first time this was missed).
2. **Add `apps/dashboard/vercel.json`** (committed to git, lives inside the Root Directory below):
   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```
   Without this, a plain Vite + React Router SPA 404s on Vercel for anything except `/` — refreshing
   or deep-linking to `/notifications`, `/settings`, etc. all fail, since those paths aren't real
   files and Vercel has no framework-level SPA fallback for a bare Vite project. Confirmed this
   rewrite is safe for the widget bundle and every other real static file: Vercel checks the
   filesystem for an existing file first and only falls back to the rewrite when nothing matches, so
   `/notifyre-widget.js` and `/favicon.svg` still serve directly, unaffected.
3. New Vercel project → import this repo, **Root Directory** set to `apps/dashboard` (Vercel's root
   directory setting works fine here, unlike Render, since Vercel's own build step runs `npm install`
   scoped to that directory correctly for this project layout).
4. **Install Command (override the default):** `npm ci --include=dev` — Vercel sets `NODE_ENV=production`
   during builds too, and `vite`/`typescript` are both `devDependencies` here; without the flag
   the install step silently skips them, and the build fails on "TypeScript... not installed" or
   similar (same class of bug as Render's, see step 3 above).
5. **Build Command:** `npm run build` (resolves to `tsc -b && vite build` from `apps/dashboard`'s own
   `package.json`).
6. **Output Directory:** `dist`.
7. **Environment variable** (set at build time, in Vercel's project settings — this gets baked into
   the JS bundle, not read at runtime):
   - `VITE_API_BASE_URL` = `https://notifyre-api.onrender.com/v1`

   Without this, the deployed dashboard falls back to `/api/v1` (only works locally, via Vite's dev
   proxy) and every API call 404s in production.
8. Deploy. Note the resulting `https://notifyre.vercel.app` URL — go back and set it as
   `CORS_ORIGINS`/`DASHBOARD_URL` on Render (step 3) if you haven't already, then redeploy the api
   so CORS actually allows it.
9. The widget bundle is now live at `https://notifyre.vercel.app/notifyre-widget.js`.

## 5. Run migrations (once)

Point `DATABASE_URL` at the real Neon connection string locally and run:
```bash
DATABASE_URL="<your-full-neon-connection-string>" npm run db:generate
DATABASE_URL="<your-full-neon-connection-string>" npm run db:migrate:deploy --workspace=@notifyre/database
```
**Quote the URL.** Neon connection strings include a query string like
`?sslmode=require&channel_binding=require` — the unquoted `&` gets parsed by zsh/bash as a
background-job operator instead of literal text (`zsh: parse error near '&''`), not a real syntax
error in the command itself.

## 6. Smoke test

```bash
curl https://notifyre-api.onrender.com/v1/status
# expect {"status":"operational",...}

# Confirm the deploy you just pushed is the one answering:
curl -s https://notifyre-api.onrender.com/health
# expect {"status":"ok","version":"1.5.0","commit":"<short SHA>","uptimeSeconds":<small>}
git rev-parse --short HEAD   # must match "commit"; a low uptime corroborates a fresh boot
```
`/health` touches neither Postgres nor Redis, so it is free to poll and safe to point Render's own
health check at. For the dashboard, open `/status` and read the two build rows at the bottom, or
run `window.__NOTIFYRE_BUILD__` in the browser console — Vercel's `VERCEL_GIT_COMMIT_SHA` is frozen
into the bundle at build time, so a stale cached bundle reports its own old SHA rather than
misleadingly picking up the new one.

Then in a real browser: sign up on the deployed dashboard → create a project → send a test
notification via curl using the real API key it gives you → confirm it shows up in the dashboard
and the widget socket receives it live. Check for console errors and confirm login survives a page
reload (this is the SameSite=None cookie actually working cross-domain, not just working by luck).

---

## Gotchas, so you don't rediscover them the hard way

- 🔥 **A Redis quota breach can suspend the whole service via Render's bandwidth bill — this
  actually happened (2026-09-18).** When Upstash exceeds its command limit it does not refuse
  connections; it accepts them and replies `ERR max requests limit exceeded`. That is a
  `ReplyError` on a healthy socket, and BullMQ only applies its retry backoff to *connection*
  errors — so the workers retried with **no delay at all**, ~768 errors/second, ~900 MB/hour
  outbound. 36.75 GB against a 5 GB allowance in ~44 hours, and Render suspended `notifyre-api`.
  Mitigated in v1.4.6 by `workers/worker-circuit-breaker.ts`. **If you ever see Render bandwidth
  climbing on a flat line with `HTTP Responses: 0 MB`, it is a background loop, not users** —
  check `Service-Initiated` in the bandwidth breakdown, then the logs for repeated Redis errors.
- **Quotas reset on the UTC month boundary, not your local one.** At 02:34 IST on Oct 1 the
  service was still suspended because UTC was still 21:04 on Sep 30 — if you're in IST that's a
  ~3.5 hour gap where it looks like the reset failed.
- **Render's free bandwidth is 5 GB/month and it is workspace-wide, not per service.** Sustained
  background egress eats it fast: 900 MB/hr exhausts it in under six hours. Upgrading tiers does
  not fix a loop — Pro's 25 GB would last about a day at that rate.

- **Idle BullMQ workers, not users, are what consume Upstash's free tier.** With BullMQ's stock
  settings an idle worker re-issues a blocking poll every 5 seconds (`drainDelay: 5`) and runs a
  stalled-job scan every 30 (`stalledInterval: 30000`). Each idle poll cycle costs ~8.5 Redis
  commands, and this app runs *two* workers (notification + digest) in the one always-on web
  service. Measured at complete idle, zero HTTP traffic: **220 commands/minute ≈ 9.5M/month**,
  against a 500k/month free tier. It hit the cap in under two days of uptime with two users.
  Fixed in `apps/api/src/workers/worker-tuning.ts` — currently `drainDelay: 300` /
  `stalledInterval: 900_000`, measured at **3.9 commands/minute ≈ 167k/month**, about a third of
  the tier. (⚠️ v1.4.5 first set 120s/5min and published "~346k/month"; that measurement window was
  too short to include the 5-minute stalled scan — the real cost there was ~487k/month, i.e. 97%
  of the quota, which is why it was tightened again in v1.4.6.) Raising `drainDelay` does **not**
  delay job pickup: enqueueing writes the queue's marker key, which wakes the blocked worker
  immediately (measured 0.20-0.33s end-to-end against a worker parked mid-block). If you add a
  third queue/worker, budget for it — every extra always-on worker is roughly another
  2 commands/minute at these settings, ~85k/month.
- **UptimeRobot's keep-alive ping is free in Redis terms but expensive in consequence.** It should
  hit `GET /health`, which makes no Redis or Postgres call at all (it was `GET /v1/status` until
  2026-11-15 — one `redis.ping()`, which Upstash doesn't bill, plus a `SELECT 1`, which Neon does
  bill in compute time; see below) — so its direct cost is zero. What it actually does is keep the Render instance awake 24/7, which is
  precisely what lets the worker polling above run continuously instead of pausing whenever the
  service idles out. It also spends ~720 of Render's 750 free instance-hours/month. If Redis
  commands (or instance-hours) ever get tight again, dropping or slowing this ping is the biggest
  single lever — paid for in ~50s cold starts, and delayed digest jobs that wait for the next wake
  instead of firing on time.
- 🔥 **Neon only scales to zero after 5 minutes with no queries, and anything that queries at
  least that often keeps it awake 24/7 — this actually happened (Nov 2026).** The free plan is
  100 CU-hours/month; an always-awake database at the minimum 0.25 CU costs 6 CU-hours/day, so it
  runs out around day 16-17 (the 2026-11 allowance was gone by the 15th). The culprit was the
  digest scheduler, an `@Interval` that ran a `groupBy` every 300s — exactly the suspend threshold
  — with the UptimeRobot ping's `SELECT 1` on top. Fixed by making the digest event-driven (no
  Postgres query while idle; measured 0 queries in 60s idle locally) and moving the ping to
  `/health`. **Render's health check path must also be `/health`** — it polls every few seconds, so
pointing it at `/v1/status` alone keeps Neon awake permanently (this is what ran out December's
allowance). **Before adding anything on a timer, ask whether it touches Postgres.** If it does
  and its period is under ~5 minutes, Neon never sleeps. When the quota is gone, every database
  call fails until the monthly reset; `/v1/status` will report `database: down`.

- **A duplicate `DATABASE_URL`/`REDIS_URL` line in your local `.env` silently wins over the local
  one, with no error at all.** dotenv keeps the *last* declaration when a key repeats within one
  file — if you ever paste the real Neon/Upstash connection strings into local `.env` for a
  one-off task (e.g. running a migration against prod) and forget to remove or comment them out
  afterward, every subsequent local `npm run dev` and every test run silently talks to production
  instead of local Docker, with zero warning. Found the hard way — a full day of local/e2e testing
  had actually been hitting real prod Postgres and Redis, not local Docker, because of exactly
  this. Keep prod connection strings as commented-out reference lines in `.env`, never active
  duplicates — see `decision-log.md`'s 2026-08-30 entry for the full account and the cleanup that
  followed.
- **`NODE_ENV=production` silently strips devDependencies during install.** Both Render and Vercel
  set/read `NODE_ENV=production` for the build step, not just the running app — and `npm ci`/
  `npm install` treats that as a signal to skip every `devDependency`. `@nestjs/cli` (`nest build`)
  and `typescript`/`vite` (the dashboard build) are all devDependencies, so the install step
  reports success while quietly leaving the actual build tools out, and the build fails right
  after with `nest: not found` or a TypeScript-not-installed error that looks unrelated to the real
  cause. CI never catches this — `ci.yml` uses `NODE_ENV: test`, and only the literal string
  `"production"` triggers the behavior. Both build commands above already include `--include=dev`
  for exactly this reason — don't drop it if you ever simplify these commands.
- **Cross-domain cookie.** No custom domain means `apps/dashboard` (Vercel) and `apps/api` (Render)
  are unrelated domains. The session cookie is `SameSite=None`/`Secure` in production specifically
  because of this — see `auth.controller.ts`'s `sessionCookieAttributes()` and
  `docs/decision-log.md`'s 2026-08-26 entry. If login silently does nothing (form submits, no
  error, but you're not logged in), check that `CORS_ORIGINS` on Render exactly matches the Vercel
  URL and that the request is actually going out `withCredentials: true`.
- **One Render account, one always-on free service.** See "The stack" note above — don't add a
  second always-on free service to the same Render account without re-checking the 750-hour math.
- **Digest scheduling is safe across instances** (⚠️ since 2026-11-15 — it was single-instance
  only while it was an `@Interval`). Each digest job ID is derived from its group and time window,
  so two instances scheduling the same group produce one job.
- **`trust proxy`** is already set for `NODE_ENV=production` in `main.ts` (one hop, matching
  Render's single edge proxy) — this is what makes `IpRateLimitGuard`/`AuthRateLimitGuard` see real
  client IPs instead of Render's proxy IP. Don't remove it if you ever move off Render to a
  multi-hop proxy setup without adjusting the hop count.
- **Widget bundle staleness.** The `cp` step in section 4 is manual — if you change `apps/widget`'s
  source and redeploy the dashboard without re-running it, the live embed script silently stays on
  the old build.
- **SPA deep-link 404s without `apps/dashboard/vercel.json`.** A bare Vite + React Router app has no
  framework-level SPA fallback on Vercel — without the rewrite in section 4, refreshing or
  deep-linking to any route besides `/` 404s. Real static files (the widget bundle, favicon) aren't
  affected by the rewrite — Vercel checks the filesystem first, the rewrite only applies when
  nothing matches.

---

✅ **Status: live** (re-confirmed 2026-10-01, running v1.4.6).

⚠️ **2026-12-27: Neon's December compute allowance ran out too**, so `/v1/status` reported
`database: down` until the monthly reset. The digest fix was live, but both timers that hit the API
still pointed at `/v1/status` (which runs `SELECT 1`): the UptimeRobot monitor and **Render's own
health check**, which fires every few seconds. Both now hit `/health`, which touches neither
Postgres nor Redis. See the Neon gotcha below.

⚠️ **This service was suspended 2026-09-18 → 2026-10-01 (~12.5 days)** by Render's bandwidth quota,
caused by a Redis-quota retry storm — see the Gotchas entry below, the Runbook at the bottom, and
`decision-log.md`'s 2026-09-20 and 2026-10-01 entries. Restored when the quotas reset on the UTC
month boundary; both fixes verified live (version `1.4.6`, billable Redis reads/writes working,
idle cost down to ~1.7 commands/min).

Earlier verification (2026-09-09). Everything that was outstanding on 2026-08-30 has since
been verified against the running deployment, not just assumed:

- `GET /v1/status` returns `operational` with **both** `database` and `redis` reporting `up` — so
  Neon and Upstash are reachable from Render and the migrations ran.
- `CORS_ORIGINS` is right: a request carrying `Origin: https://notifyre.vercel.app` comes back with
  `access-control-allow-origin: https://notifyre.vercel.app` and `access-control-allow-credentials:
  true` (both needed for the session cookie).
- `VITE_API_BASE_URL` is right: the deployed dashboard bundle contains
  `https://notifyre-api.onrender.com/v1`.
- `DASHBOARD_URL` is right: Google's callback redirects land back on `notifyre.vercel.app`.
- The widget bundle serves from Vercel (`/notifyre-widget.js` → 200).
- Both login paths have been driven end to end in production: email+password, and Google OAuth
  (which surfaced two real prod-only bugs along the way — see `decision-log.md`'s 2026-08-31
  entries for the callback redirect target and the wrong `GOOGLE_CLIENT_SECRET`).

⚠️ The one thing still **not** formally re-run against production is section 6's full smoke test —
specifically the send-a-notification-and-confirm-delivery leg, which writes rows to the production
database. Everything it depends on (auth, project creation, API-key issuance) is exercised by the
live login flows above; the send leg is deliberately left for a deliberate, cleaned-up run rather
than casually seeding prod (see `decision-log.md`'s 2026-08-30 entry on the earlier accidental
prod-data pollution and the standing rule it produced).

Earlier note, kept for the record: one real build failure was hit and fixed during the initial
deploy (`NODE_ENV=production` stripping devDependencies — see the Gotchas entry and
`decision-log.md`'s 2026-08-30 entry).

---

## Runbook: the service got suspended / a provider quota blew

Written after the 2026-09-18 outage. Work top to bottom.

1. **Identify which quota.** Render suspension → check *Bandwidth*. Upstash email → check
   *commands*. Neon → compute hours (Neon console → project → Usage; anything querying at least
   every 5 minutes keeps it awake — see the Neon gotcha above).
2. **Rule out users immediately.** In Render's bandwidth breakdown, `HTTP Responses` and
   `Websocket Responses` are user-facing traffic; `Service-Initiated` is your app calling out.
   If the first two are ~0 and the third is large, **it is a background loop, not traffic** —
   don't go looking for a DDoS.
3. **Read the shape of the graph.** A vertical step to a dead-flat plateau is a machine in a
   loop. Humans produce ragged, diurnal curves.
4. **Find the loop in the logs.** Look for the same error repeating at high frequency. Since
   v1.4.6 the circuit breaker announces itself: `Circuit breaker OPEN for queue "..."`.
5. **Contain it while you can't deploy.** You cannot deploy to a suspended service, so the
   lever available is **pausing the UptimeRobot monitor**. A free Render instance spins down after
   ~15 min with no *inbound* request, and a spun-down service runs no workers — so even if it
   resumes on bad code, a loop can only run in ~15-minute bursts instead of indefinitely. If you
   need a harder stop, deleting `API_KEY_SECRET` crashes the app at boot (required by
   `config.validation.ts`, but its value is used nowhere else, so restore it to any string);
   `ConfigModule` validates before the first Redis connection is opened.
6. **Fix before restoring.** Restoring the service with the loop still running just burns the
   next allowance — at 900 MB/hr even a paid 25 GB tier lasts about a day. Deploy the fix first,
   confirm the dependency is healthy, then lift the suspension.
7. **"It's up" ≠ "the fix is live."** A resumed service can come back on the last *built image*,
   not your latest commit. Check which code is actually running before trusting it:
   ```bash
   curl -s https://notifyre-api.onrender.com/health   # compare "commit" to git rev-parse --short HEAD
   ```
   Compare the **commit**, not the version: a fix pushed without a version bump reports the same
   version as the broken build it replaced. (⚠️ Before v1.5.0 this step read the version from
   `/docs-json`, the only identity the API exposed then.) If the commit isn't the one you expect,
   trigger a **Manual Deploy → latest commit**. (Saving any
   env-var change also forces a fresh build from the latest commit.) Re-enable UptimeRobot only
   **after** that check passes.
8. **Verify with a billable operation, not a health check.** `GET /v1/status` only runs
   `redis.ping()` (and a `SELECT 1`), and Upstash doesn't bill `PING` — it can answer fine while every real command
   is rejected. Hit something that does a genuine read/write (a failed login exercises
   `cache.get` + `cache.set`; a 401 means Redis is really working, a 500 means it isn't).
9. **Check the *other* providers.** These failures cascade: the Redis quota caused the Render
   bandwidth breach. After any incident, check Upstash commands, Render bandwidth *and*
   instance-hours, and Neon compute before declaring it over.

