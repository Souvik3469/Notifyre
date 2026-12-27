#!/usr/bin/env node
// Seeds (or repairs) the shared demo account the README points recruiters at.
//
//   node scripts/seed-demo.mjs                      # production API
//   NOTIFYRE_API_URL=http://localhost:3001/v1 node scripts/seed-demo.mjs
//
// Safe to run again at any time. It logs in if the account already exists, reuses the
// "Acme Store" project (renaming it back if a visitor changed it), recreates deleted
// templates and restores edited ones, and re-sends every notification with the same
// idempotency key, so existing ones are deduplicated rather than duplicated.
//
// The project is created through the API, so it is always in test mode: every email is
// validated but suppressed, and nothing reaches a real inbox (see providers/email.provider.ts).
// On an existing project the script issues its own API key and revokes it when it finishes.
//
// The demo credentials are public on purpose; they are printed in the README.

const API =
  process.env.NOTIFYRE_API_URL ?? "https://notifyre-api.onrender.com/v1";
const EMAIL = process.env.DEMO_EMAIL ?? "demo@example.com";
const PASSWORD = process.env.DEMO_PASSWORD ?? "notifyre-demo";
const PROJECT_NAME = "Acme Store";

let cookie = "";

async function call(method, path, body, apiKey) {
  const headers = { "content-type": "application/json" };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  else if (cookie) headers.cookie = cookie;

  const res = await fetch(API + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, ok: res.ok, data };
}

function must(result, what) {
  if (!result.ok) {
    throw new Error(
      `${what} failed: HTTP ${result.status} ${JSON.stringify(result.data).slice(0, 300)}`,
    );
  }
  return result.data;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- 1. Account and project -------------------------------------------------------------

const signup = await call("POST", "/auth/signup", {
  email: EMAIL,
  password: PASSWORD,
  name: "Priya Shah",
});
if (signup.status === 409) {
  must(
    await call("POST", "/auth/login", { email: EMAIL, password: PASSWORD }),
    "login",
  );
} else {
  must(signup, "signup");
}

const me = must(await call("GET", "/auth/me"), "load account");
let project =
  me.projects.find((p) => p.name === PROJECT_NAME) ?? me.projects[0];
let apiKey;
let issuedForThisRun = false;

if (!project) {
  const created = must(
    await call("POST", "/projects", { name: PROJECT_NAME }),
    "create project",
  );
  project = created.project;
  apiKey = created.apiKey;
} else {
  if (project.name !== PROJECT_NAME) {
    must(
      await call("PATCH", `/projects/${project.id}`, { name: PROJECT_NAME }),
      "rename project",
    );
  }
  apiKey = must(
    await call("POST", `/projects/${project.id}/api-keys`, {
      name: "demo-seed",
    }),
    "issue API key",
  );
  issuedForThisRun = true;
}
const key = apiKey.key;

// --- 2. Templates -----------------------------------------------------------------------

const TEMPLATES = [
  {
    name: "order-shipped",
    type: "order.shipped",
    subject: "Your order {{orderNumber}} has shipped",
    title: "Order {{orderNumber}} shipped",
    body: "Arriving {{eta}}. Track it from your orders page.",
  },
  {
    name: "payment-failed",
    type: "payment.failed",
    subject: "Payment failed for {{plan}}",
    title: "Payment failed",
    body: "We couldn't charge your card for {{plan}}. Update it to keep your plan.",
  },
  {
    name: "comment-mention",
    type: "comment.mention",
    subject: "{{actor}} mentioned you",
    title: "{{actor}} mentioned you",
    body: '"{{snippet}}"',
  },
  {
    name: "weekly-report",
    type: "report.weekly",
    subject: "Your weekly store report",
    title: "Weekly report ready",
    body: "{{orders}} orders, {{revenue}} revenue this week.",
  },
];

const existing = must(
  await call("GET", "/templates", undefined, key),
  "list templates",
);
const templateIdByType = {};
for (const t of TEMPLATES) {
  const payload = {
    name: t.name,
    type: t.type,
    email: { subject: t.subject, html: `<p>${t.body}</p>`, text: t.body },
    inapp: { title: t.title, body: t.body },
  };
  const found = existing.find((e) => e.name === t.name);
  const saved = found
    ? must(
        await call("PUT", `/templates/${found.id}`, payload, key),
        `update template ${t.name}`,
      )
    : must(
        await call("POST", "/templates", payload, key),
        `create template ${t.name}`,
      );
  templateIdByType[t.type] = saved.id;
}

// --- 3. Preferences: a mix, so the preferences page and routing have something to show ---

const ALL_ON = [
  { notificationType: "*", channel: "email", enabled: true },
  { notificationType: "*", channel: "inapp", enabled: true },
];
const PREFERENCES = {
  usr_ananya: ALL_ON,
  usr_john: ALL_ON,
  usr_sofia: ALL_ON,
  usr_kenji: ALL_ON,
  usr_rahul: [
    {
      notificationType: "comment.mention",
      channel: "email",
      enabled: true,
      frequency: "DIGEST",
    },
    { notificationType: "report.weekly", channel: "email", enabled: false },
  ],
  usr_meera: [{ notificationType: "*", channel: "email", enabled: false }],
};
for (const [userId, preferences] of Object.entries(PREFERENCES)) {
  must(
    await call("PUT", `/preferences/${userId}`, { preferences }, key),
    `preferences for ${userId}`,
  );
}

// --- 4. Notifications -------------------------------------------------------------------

const USERS = [
  "usr_ananya",
  "usr_rahul",
  "usr_meera",
  "usr_john",
  "usr_sofia",
  "usr_kenji",
];
const DATA = {
  "order.shipped": (i) => ({ orderNumber: `#${4810 + i}`, eta: "Thursday" }),
  "payment.failed": () => ({ plan: "Pro" }),
  "comment.mention": (i) => ({
    actor: ["Ananya", "Kenji", "Sofia"][i % 3],
    snippet: "Can you check the return flow before Friday?",
  }),
  "report.weekly": (i) => ({
    orders: 120 + i * 7,
    revenue: `₹${(84000 + i * 1300).toLocaleString("en-IN")}`,
  }),
};
const TYPES = Object.keys(DATA);
// Two sends deliberately leave out data.email, so the email channel fails on them and the
// failure view and delivery rate show something real.
const NO_EMAIL = new Set([9, 31]);

let accepted = 0;
for (let i = 0; i < 46; i++) {
  const type = TYPES[i % 7 === 0 ? 1 : i % 3 === 0 ? 3 : i % 2 ? 0 : 2];
  const userId = USERS[i % USERS.length];
  const data = { ...DATA[type](i) };
  if (!NO_EMAIL.has(i))
    data.email = `${userId.replace("usr_", "")}@example.com`;

  const res = await call(
    "POST",
    "/notifications",
    {
      userId,
      type,
      idempotencyKey: `demo-${type}-${i}`,
      templateId: templateIdByType[type],
      data,
      ...(i % 3 === 0 || i === 31 ? { channels: ["email", "inapp"] } : {}),
    },
    key,
  );
  if (res.ok) accepted++;
  else
    console.warn(
      `send ${i} failed: HTTP ${res.status} ${JSON.stringify(res.data).slice(0, 200)}`,
    );
  await sleep(400); // stay well under the per-key rate limit
}

// One repeat of the first send, so the dedup behaviour is visible.
await call(
  "POST",
  "/notifications",
  {
    userId: "usr_ananya",
    type: "order.shipped",
    idempotencyKey: "demo-order.shipped-0",
    templateId: templateIdByType["order.shipped"],
    data: DATA["order.shipped"](0),
  },
  key,
);

// --- 5. Revoke the key this run issued (a brand-new project keeps its Default Key) ------

if (issuedForThisRun) {
  must(
    await call("DELETE", `/projects/${project.id}/api-keys/${apiKey.id}`),
    "revoke seed API key",
  );
}

console.log(`Demo ready: ${accepted}/46 sends accepted for ${EMAIL} on ${API}`);
