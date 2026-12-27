# User journeys — and how to test each one

Every feature Notifyre has, written as something a person actually sets out to do, with
step-by-step instructions to try it and what you should see. No knowledge of the code is needed:
you need a browser, a terminal that can run `curl`, and about an hour to go through everything.

For the automated test suites and a database-level walkthrough, see [`testing.md`](testing.md).

An interactive version of this guide is in [`user-journeys.html`](user-journeys.html): open it in a
browser for a product overview, copy buttons, commands that fill in your API key, and a Pass / Fail /
Skip tracker that exports your results as Markdown. Keep the two in sync when either changes.

---

## Before you start

**Where to test.** Everything works on the live deployment:

| | URL |
|---|---|
| Dashboard and landing page | https://notifyre.vercel.app |
| API | https://notifyre-api.onrender.com/v1 |
| Status page | https://notifyre.vercel.app/status |

To test locally instead, follow [`development.md`](development.md) and use
`http://localhost:3000` for the dashboard and `http://localhost:3001/v1` for the API.

**Three things worth knowing first:**

- **The API sleeps when idle.** It runs on Render's free tier, so the first request after a quiet
  spell can take 30 seconds or more. That's a cold start, not a failure; repeat the request.
- **New projects are in test mode, so email never leaves.** An email send is processed, validated
  and recorded as delivered, but nothing reaches a real inbox. In-app notifications work normally.
- **Run the rate-limit tests locally, never against the live API.** The live Redis is on a metered
  free tier, and hammering it on purpose spends the monthly allowance. Journey 19 explains this.

**Set up your terminal once.** After journey 4 gives you an API key, run this in the terminal you'll
use for the rest (replace the key with your own):

```bash
export API=https://notifyre-api.onrender.com/v1
export KEY=nfy_test_paste_your_key_here
```

Every `curl` below uses these two variables. Use made-up user IDs like `usr_alice`; they're your
app's end users, not Notifyre accounts, and don't need to exist anywhere first.

---

## The journeys at a glance

| # | Journey | Who | Where |
|---|---|---|---|
| 1 | [Explore the landing page](#1-explore-the-landing-page) | Visitor | Browser |
| 2 | [Sign up and create a first project](#2-sign-up-and-create-a-first-project) | Developer | Browser |
| 3 | [Log out, log back in, and sign in with Google](#3-log-out-log-back-in-and-sign-in-with-google) | Developer | Browser |
| 4 | [Get an API key and rename the project](#4-get-an-api-key-and-rename-the-project) | Developer | Browser |
| 5 | [Send a first notification and follow it](#5-send-a-first-notification-and-follow-it) | Developer | Terminal + browser |
| 6 | [Retry safely without sending twice](#6-retry-safely-without-sending-twice) | Developer | Terminal |
| 7 | [See notifications arrive live in the bell](#7-see-notifications-arrive-live-in-the-bell) | Developer + end user | Terminal + browser |
| 8 | [Respect a user's preferences](#8-respect-a-users-preferences) | Developer | Browser + terminal |
| 9 | [Let end users choose from inside the bell](#9-let-end-users-choose-from-inside-the-bell) | End user | Browser |
| 10 | [Batch notifications into a digest](#10-batch-notifications-into-a-digest) | Developer | Browser + terminal |
| 11 | [Schedule a notification for later](#11-schedule-a-notification-for-later) | Developer | Terminal |
| 12 | [Write content once with templates](#12-write-content-once-with-templates) | Developer | Browser + terminal |
| 13 | [Send email](#13-send-email) | Developer | Terminal + browser |
| 14 | [Read delivery analytics](#14-read-delivery-analytics) | Developer | Browser |
| 15 | [Run several projects from one account](#15-run-several-projects-from-one-account) | Developer | Browser + terminal |
| 16 | [Revoke a leaked API key](#16-revoke-a-leaked-api-key) | Developer | Browser + terminal |
| 17 | [Check system status and which build is live](#17-check-system-status-and-which-build-is-live) | Anyone | Browser |
| 18 | [Get clear errors for bad requests](#18-get-clear-errors-for-bad-requests) | Developer | Terminal |
| 19 | [Hit the rate limits (local only)](#19-hit-the-rate-limits-local-only) | Developer | Terminal |
| 20 | [Let an AI agent send notifications (local)](#20-let-an-ai-agent-send-notifications-local) | Developer | Claude Desktop / Claude Code |
| 21 | [Browse the API reference](#21-browse-the-api-reference) | Developer | Browser |

A checklist to record results is at the [end](#results-checklist).

---

## 1. Explore the landing page

**Goal:** a visitor understands what Notifyre does and how to use it without signing up.

1. Open https://notifyre.vercel.app.
2. Click **How it works**, **Features**, **Quickstart** and **Agents** in the top navigation.
3. In the Quickstart section, click each of the six steps on the left, then the **Node.js** /
   **cURL** tabs on step 2. Click the copy icon on any example.
4. Click the sun/moon icon (top right) to switch between light and dark mode, then reload.
5. Click **Status** in the navigation.

**You should see:**
- Each navigation link scrolls to its section.
- The code panel changes with each step, and the copy icon briefly turns into a tick.
- The theme switches immediately and is still applied after the reload.
- The Agents section and the delivery log are labelled **Example**: illustrative, not live data.
- **Status** opens the status page without asking you to log in.

---

## 2. Sign up and create a first project

**Goal:** a new developer gets from zero to a working project.

1. On the landing page, click **Get started**.
2. Switch to **Sign up**, enter a name, an email address and a password, then click **Sign up**.
3. On **Create your project**, enter a name (for example `My Shop`) and click **Create project**.

**You should see:**
- After signing up, you're asked to create a project before you can see anything else.
- After creating it, you land on **Notifications**, which is empty ("No notifications yet").
- Your initials appear in the profile button, top right.

**Also try:**
- Sign up again with the **same email**: it's rejected ("An account with this email already
  exists").
- Make 10 sign-up attempts within 15 minutes: the next one is refused with a rate-limit message.
  The limit applies both per IP address and per email address.

---

## 3. Log out, log back in, and sign in with Google

**Goal:** sessions behave the way a user expects.

1. Click your initials, top right. Check that your name and email are shown, then click **Log out**.
2. Go to https://notifyre.vercel.app/login, enter the same email and password, and click
   **Log in**.
3. Reload the page.
4. While still logged in, open `/login` directly.
5. Log out, then click **Continue with Google** and complete Google's sign-in.

**You should see:**
- Logging out returns you to the login page; going back to `/notifications` sends you to login again.
- Logging back in shows the **same project and data** as before.
- A reload keeps you logged in (sessions last 7 days, renewed as you use them).
- Opening `/login` while logged in takes you straight to Notifications instead of showing the form.
- Google sign-in lands you on Notifications. If your Google email matches an existing account,
  you're in that account; otherwise a new one is created.

**Also try:**
- A wrong password shows a generic error that doesn't say whether the email or the password was
  wrong.
- After 10 failed attempts in 15 minutes, login is refused with a rate-limit message.
- Cancel on Google's screen: you're back on `/login` with "Google sign-in was cancelled."

---

## 4. Get an API key and rename the project

**Goal:** the developer gets the credential their backend will use.

1. Go to **Settings**.
2. Under **API keys**, enter a name such as `Testing` and click **Create key**.
3. Copy the key. It starts with `nfy_test_`.
4. Click **Done**, then reload the page.
5. Under **Project name**, change the name and click **Save**.

**You should see:**
- The full key is shown once with "Copy this key now — it won't be shown again."
- After **Done** or a reload, the table shows only the key's prefix, never the whole key.
- The new name appears in the project switcher straight away, without a reload.

Now run the terminal setup from [Before you start](#before-you-start) with this key.

---

## 5. Send a first notification and follow it

**Goal:** the core loop: one API call, delivered, and visible in the dashboard.

1. Send an in-app notification:
   ```bash
   curl -s -X POST $API/notifications \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_alice", "type": "order.shipped", "idempotencyKey": "test-001",
           "data": { "inappTitle": "Your order has shipped", "inappBody": "Order #1234 is on its way." } }'
   ```
2. Open **Notifications** in the dashboard.
3. Type `usr_alice` into **Filter by userId…**.
4. Click the notification.

**You should see:**
- The API replies immediately with a `notificationId`, `"status": "queued"` and
  `"duplicate": false`. It confirms acceptance, not delivery.
- Within a second or two, the notification appears in the list as **delivered**, channel
  `inapp`.
- The detail page shows a **Delivery timeline**: a *sending* row, then a *delivered* row.

**Also try:**
- Fetch it from the terminal: `curl -s $API/notifications/<notificationId> -H "Authorization: Bearer $KEY"`.
- Leave out `inappTitle`: the bell uses the notification's `type` as its title.

---

## 6. Retry safely without sending twice

**Goal:** a network retry never turns into a duplicate notification.

1. Run the exact command from journey 5 again, with the same `"idempotencyKey": "test-001"`.
2. Refresh **Notifications** in the dashboard.

**You should see:**
- The reply has `"duplicate": true` and the **same** `notificationId` as the first time.
- Still only one notification in the list for `usr_alice`.

The key only needs to be unique per real-world event: an order ID plus the event name is typical.

---

## 7. See notifications arrive live in the bell

**Goal:** the end user sees a notification the moment it's sent, inside your app.

1. Get a token for one end user. In real use, your server does this for whoever is logged in:
   ```bash
   curl -s -X POST $API/widget/token \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_alice" }'
   ```
   Copy the `token` value. It's valid for one hour.
2. Save this as `bell.html` anywhere on your computer, paste the token in, and open it in a
   browser:
   ```html
   <!doctype html>
   <html>
     <body>
       <h1>My app</h1>
       <script src="https://notifyre.vercel.app/notifyre-widget.js"></script>
       <script>
         NotifyreWidget.initNotifyre({ userId: 'usr_alice', token: 'PASTE_TOKEN_HERE' })
       </script>
     </body>
   </html>
   ```
3. **Keep that page open**, and send a new notification to `usr_alice` (journey 5's command with a
   new key, for example `"idempotencyKey": "test-002"`).
4. Click the bell, then click the notification.

**You should see:**
- A bell appears on the page. When you send, an unread badge appears on it **without reloading**.
- The panel shows the title and body. Clicking an item marks it read and the badge count drops.

**Good to know:**
- The bell only shows notifications that arrive **while the page is open**. It doesn't load
  history, so a reload starts with an empty bell. The full history is in the dashboard.
- A notification sent to a **different** user ID never appears in this bell.
- Once the token expires (after an hour), mint a new one.

---

## 8. Respect a user's preferences

**Goal:** a user who has opted out of something doesn't get it, and you can see why.

1. In the dashboard, go to **Preferences**, enter `usr_bob` and click **Load**. It shows "No rules
   yet".
2. Click **Add rule**. A new rule starts as channel `email`, not enabled. Set **Notification
   type** to `promo.offer`, change **Channel** to `inapp`, leave **Enabled** unticked, and click
   **Save changes**.
3. Send `usr_bob` a promotion:
   ```bash
   curl -s -X POST $API/notifications \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_bob", "type": "promo.offer", "idempotencyKey": "promo-001",
           "data": { "inappTitle": "20% off this weekend" } }'
   ```
4. Then send `usr_bob` a different type (`order.shipped`, key `bob-order-001`).

**You should see:**
- The promotion is accepted (`queued`), then shows as **failed** in the dashboard with an **empty
  delivery timeline**: nothing was attempted, because Bob opted out. That's correct behaviour, not
  an error.
- The `order.shipped` notification is delivered normally. The rule only covers `promo.offer`.

**Also try the wildcard:**
- Add a rule with type `*` (every type), channel `inapp`, **Enabled** unticked, and save. Now
  `order.shipped` is blocked too.
- Add a specific rule for `order.shipped` with **Enabled** ticked. A rule for a specific type
  beats the `*` wildcard, so order updates get through again while everything else stays blocked.
- **Remove** a rule and **Save changes**: the next send behaves as if the rule never existed.

---

## 9. Let end users choose from inside the bell

**Goal:** an end user manages their own notifications without you building a settings page.

1. Open `bell.html` from journey 7 (mint a fresh token if an hour has passed).
2. Open the bell and click the **gear** icon in the panel header.
3. Switch **In-app** off.
4. In the dashboard, go to **Preferences** and load `usr_alice`.

**You should see:**
- The gear switches the panel to toggles for **Email** and **In-app**, both on by default.
- After switching In-app off, the dashboard shows a new rule for `usr_alice`: type `*`, channel
  `inapp`, not enabled. The bell and the dashboard write the same preferences.
- Sending `usr_alice` an in-app notification now fails with an empty timeline, as in journey 8.

Switch it back on before continuing.

---

## 10. Batch notifications into a digest

**Goal:** a burst of notifications becomes one summary instead of spamming the user.

1. In **Preferences**, load `usr_carol`, add a rule: type `comment.mention`, channel `inapp`,
   **Enabled** ticked, **Frequency** set to **Digest**. Save.
2. Send three mentions with different keys:
   ```bash
   for i in 1 2 3; do
     curl -s -X POST $API/notifications \
       -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
       -d "{ \"userId\": \"usr_carol\", \"type\": \"comment.mention\", \"idempotencyKey\": \"mention-$i\",
             \"data\": { \"inappTitle\": \"You were mentioned ($i)\" } }"
   done
   ```
3. Filter **Notifications** by `usr_carol`, wait about **5 minutes**, then refresh.

**You should see:**
- At first, all three show as **queued**. They're waiting for the digest, not stuck.
- Within 5 minutes of the first send (digests go out at the end of each 5-minute window on the
  live deployment), one new notification appears
  and is delivered: **"3 new comment.mention updates"**.
- The three originals stay **queued** permanently. Their delivery is the summary.

Locally, set `DIGEST_INTERVAL_SECONDS=15` in `.env` to see it within seconds.

---

## 11. Schedule a notification for later

**Goal:** send now, deliver at a set time.

1. Pick a time about two minutes from now, in UTC. On macOS:
   `date -u -v+2M +%Y-%m-%dT%H:%M:%SZ`; on Linux: `date -u -d '+2 min' +%Y-%m-%dT%H:%M:%SZ`.
2. Send with `scheduledAt`, replacing the example time with yours:
   ```bash
   curl -s -X POST $API/notifications \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_alice", "type": "reminder", "idempotencyKey": "remind-001",
           "scheduledAt": "2026-11-06T15:30:00Z", "data": { "inappTitle": "Your meeting starts soon" } }'
   ```
3. Open the notification in the dashboard straight away, then again after the scheduled time.

**You should see:**
- The reply echoes `scheduledAt`. The detail page shows "Scheduled for …" and the status is
  **queued**.
- After the scheduled time, it moves to **delivered** (and appears in an open bell for
  `usr_alice`).
- A `scheduledAt` in the past is treated as "send now".

---

## 12. Write content once with templates

**Goal:** keep notification wording in one place and fill in details per send.

1. Go to **Templates** and click **New template**.
2. Fill in:
   - **Name:** `Order shipped`, **Type:** `order.shipped`
   - **In-app** **Title:** `Order {{orderNumber}} shipped`, **Body:** `Arriving {{eta}}.`
3. Under **Preview variables**, type values for `orderNumber` and `eta`, and watch the preview.
4. Click **Save template**, then open it again from the list and copy its ID from the address bar
   (`/templates/<id>`).
5. Send using the template:
   ```bash
   curl -s -X POST $API/notifications \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_alice", "type": "order.shipped", "idempotencyKey": "tmpl-001",
           "templateId": "PASTE_TEMPLATE_ID", "data": { "orderNumber": "1234", "eta": "Thursday" } }'
   ```
6. Back in the template, click **Delete template** and confirm.

**You should see:**
- The preview fills in your sample values as you type, and an input appears for every
  `{{variable}}` you use.
- The sent notification reads "Order 1234 shipped" / "Arriving Thursday." (check it in an open
  bell).
- Deleting a template that's already been used is **refused**, with a message that it's in use.
  A template that has never been sent can be deleted.

**Good to know:** a variable you don't supply renders as an empty gap, not an error, so check the
preview. Values are HTML-escaped, so a value like `<b>hi</b>` shows as literal text.

---

## 13. Send email

**Goal:** check the email channel end to end without sending real email.

New projects default to **in-app only**, so email has to be requested explicitly with `channels`.
Note that an explicit `channels` list **skips the user's preferences**. That's a known gap, recorded
in [`decision-log.md`](decision-log.md) (2026-11-02).

1. A complete email send:
   ```bash
   curl -s -X POST $API/notifications \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_alice", "type": "welcome", "idempotencyKey": "email-001",
           "channels": ["email"],
           "data": { "email": "alice@example.com", "emailSubject": "Welcome!",
                     "emailHtml": "<p>Thanks for joining.</p>" } }'
   ```
2. Email and in-app together, with the recipient address missing:
   ```bash
   curl -s -X POST $API/notifications \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{ "userId": "usr_alice", "type": "welcome", "idempotencyKey": "email-002",
           "channels": ["email", "inapp"],
           "data": { "emailSubject": "Welcome!", "emailHtml": "<p>Hi</p>", "inappTitle": "Welcome!" } }'
   ```
3. Open both in the dashboard.

**You should see:**
- The first is **delivered**. Because the project is in test mode, it's recorded as sent but
  nothing goes out.
- The second is **partially delivered**: in-app delivered, email failed. The email row's error
  says the email channel requires `data.email`.

---

## 14. Read delivery analytics

**Goal:** see at a glance how much was sent and how much got through.

1. Go to **Analytics** after working through the journeys above.

**You should see:**
- Four cards: **Sent**, **Delivered**, **Failed** and **Delivery rate**. They count delivery
  *attempts*, per channel, so an opted-out send from journeys 8–9 doesn't appear (nothing was
  attempted), while a failed email attempt from journey 13 does.
- A **Delivery over time** chart, and a breakdown **By channel** with in-app and email separately.

---

## 15. Run several projects from one account

**Goal:** keep separate apps separate, under one login.

1. Open the project switcher (top of the navigation) and choose **New project**. Name it
   `Second app` and create it.
2. Look at **Notifications**, **Templates** and **Settings**.
3. Create an API key for this project in **Settings**.
4. Using the **first** project's key, try to read a notification that belongs to it, then the same
   request with the **second** project's key:
   ```bash
   curl -s $API/notifications/<id-from-journey-5> -H "Authorization: Bearer <second-project-key>"
   ```
5. Switch back to the first project with the switcher, then reload the page.

**You should see:**
- The new project becomes active immediately, and its pages are empty: none of the first project's
  data shows through.
- The second project's key gets **404 Not Found** for the first project's notification.
- After switching back and reloading, you're still on the first project. The choice is remembered
  by the server, not just the browser tab.

---

## 16. Revoke a leaked API key

**Goal:** a key that leaks can be shut off without affecting the others.

1. In **Settings**, create a key called `Leaked` and copy it.
2. Confirm it works: `curl -s $API/notifications -H "Authorization: Bearer <leaked-key>"`.
3. Click **Revoke** next to it and confirm.
4. Repeat step 2.

**You should see:**
- The key stays in the table, marked **Revoked**, rather than disappearing.
- Requests with it are rejected with **401 Unauthorized**. Your other keys keep working.

**Good to know:** keys are cached for up to 5 minutes, so a revoked key can keep working for a few
minutes. This is a known, documented issue (`security-audit.md` finding #7).

---

## 17. Check system status and which build is live

**Goal:** anyone can tell whether Notifyre is up, and exactly which version is running.

1. Open https://notifyre.vercel.app/status, logged in or not.
2. Open https://notifyre-api.onrender.com/health.

**You should see:**
- The status page reports **Database** and **Queue & cache (Redis)**, refreshing every 10 seconds.
- At the bottom, the version and commit of both the **API** and the **Dashboard**.
- `/health` returns the same API version and commit. After a deploy, the commit changes and
  `uptimeSeconds` restarts near zero; that's how you confirm a deploy went live.

---

## 18. Get clear errors for bad requests

**Goal:** mistakes come back as a clear, consistent error, never a silent failure.

Every error has the shape `{ "error": { "code": "...", "message": "...", "details": ... } }`.

| Try this | Expected |
|---|---|
| Send with `"userId"` left out | `400`, `VALIDATION_ERROR`, naming the missing field |
| Send with an extra field such as `"priority": "high"` | `400`, `VALIDATION_ERROR` — unknown fields are rejected, not ignored |
| Any request with `Authorization: Bearer nfy_test_wrong` | `401`, `UNAUTHORIZED` |
| Any request with no `Authorization` header and no login | `401`, `UNAUTHORIZED` |
| `GET $API/notifications/00000000-0000-0000-0000-000000000000` | `404`, `NOT_FOUND` |
| An `inappActionUrl` of `javascript:alert(1)` | Delivered, but without the link — only `http(s)` links are kept |

---

## 19. Hit the rate limits (local only)

**Goal:** confirm a runaway client gets throttled. **Run this against a local stack only**; on the
live deployment it would spend the metered Redis allowance for no benefit.

1. With the local API running and `API=http://localhost:3001/v1`, send 101 requests in under a
   minute:
   ```bash
   for i in $(seq 1 101); do
     curl -s -o /dev/null -w "%{http_code}\n" $API/notifications -H "Authorization: Bearer $KEY"
   done | sort | uniq -c
   ```

**You should see:** 100 responses with `200` and the rest with `429` (`RATE_LIMITED`). The limit is
100 requests per minute per project and resets the next minute.

---

## 20. Let an AI agent send notifications (local)

**Goal:** an AI assistant (Claude Desktop, Claude Code) sends and checks notifications through
Notifyre's MCP server.

1. Follow the setup in [`packages/mcp/README.md`](../packages/mcp/README.md) to run the local
   stack and connect the server to your client.
2. Ask the agent: *"Tell user demo-1 their build finished, then check it arrived."*
3. Turn off in-app for `demo-2` (journey 8), then ask: *"Send demo-2 the same message and tell me
   whether they got it."*
4. Ask for something that isn't possible, such as *"Create a new API key."*

**You should see:**
- The agent calls `send_notification`, then `get_notification` once, and reports **delivered**.
- For `demo-2`, it reports that the user **opted out**, and doesn't try to turn their preference
  back on.
- It explains that it can't create API keys. That tool deliberately doesn't exist
  ([`mcp.md`](mcp.md) lists every exclusion).

---

## 21. Browse the API reference

**Goal:** a developer can explore and try every endpoint without reading code.

1. Open https://notifyre-api.onrender.com/docs.
2. Click **Authorize**, paste your API key, then expand `POST /v1/notifications` and use
   **Try it out**.

**You should see:** every endpoint grouped by area, with request and response examples, and a real
`202` response when you try a send. The written reference is [`api-contract.md`](api-contract.md).

---

## Results checklist

Copy this list and tick as you go.

```
[ ]  1  Landing page: nav, quickstart steps and tabs, copy, theme persists, status link
[ ]  2  Sign up → create project → empty Notifications; duplicate email rejected
[ ]  3  Logout / login keeps data; session survives reload; /login redirects when logged in; Google
[ ]  4  API key shown once, prefix only afterwards; project rename updates immediately
[ ]  5  Send → 202 queued → delivered with sending/delivered timeline
[ ]  6  Same idempotency key → duplicate: true, one notification
[ ]  7  Bell shows live notification, badge, mark as read; other users' notifications never appear
[ ]  8  Opt-out → failed with empty timeline; specific rule beats * wildcard
[ ]  9  Bell gear toggles write the same preferences as the dashboard
[ ] 10  Three digest sends stay queued → one "3 new … updates" summary
[ ] 11  Scheduled send stays queued until its time, then delivers
[ ] 12  Template preview, send with variables, delete-in-use refused
[ ] 13  Email delivered (sandboxed); missing data.email → partially delivered
[ ] 14  Analytics cards, chart and per-channel breakdown match what was sent
[ ] 15  Second project is isolated (404 across projects); active project survives reload
[ ] 16  Revoked key → 401 (after the cache window); other keys unaffected
[ ] 17  Status page and /health show the same API commit
[ ] 18  400 / 401 / 404 errors in the standard shape; javascript: links dropped
[ ] 19  (local) 101st request in a minute → 429
[ ] 20  (local) Agent sends, checks, reports an opt-out without overriding it
[ ] 21  Swagger: authorize and try a send
```

If something doesn't match what's described here, note the journey number, what you did and what
you saw. The notification's ID and the commit from `/health` make it much faster to track down.
