# Database Schema — Notifyre

**Version:** 1.1 — current through Phase 3 (2026-08-17)'s digest/batching addition
**Source of truth:** `packages/database/prisma/schema.prisma`

---

## Entity Relationship Overview

```
users ──────────────────── team_members ─────────────── projects
                                                            │
                          ┌─────────────────────────────────┼───────────────────┐
                          │                                 │                   │
                       api_keys                         templates      pending_digest_items
                                                            │                   │
                    ┌───────────────────────────────────────┤                   │
                    │                                       │                   │
               notifications ◄──────────────────── user_preferences             │
                    │       ◄──────────────────────────────────────────────────┘
               delivery_logs
```
`notifications` ← `pending_digest_items` since Phase 3 (2026-08-17) — one row per individual
notification event deferred to a digest batch, cleared once the batch's summary notification sends.

---

## Tables

### `users`
Dashboard account holders (people who log into Notifyre to manage their projects).

```sql
users
  id              UUID         PK  default: gen_random_uuid()
  email           TEXT         UNIQUE NOT NULL
  name            TEXT         NOT NULL
  password_hash   TEXT         NOT NULL  -- ⚠️ 2026-08-30: NOT NULL even for a Google-only
                                          -- account (no separate nullable "auth method" column) —
                                          -- AuthService.handleGoogleCallback() fills it with a
                                          -- random, deliberately-not-a-valid-bcrypt-hash string
                                          -- (prefixed 'oauth-google:'), so bcrypt.compare() always
                                          -- returns false against it and the row still satisfies
                                          -- the NOT NULL constraint without a schema change
  email_verified  BOOLEAN      default: false  -- true for a Google-created account (Google's own
                                                -- OAuth flow already verified it)
  created_at      TIMESTAMPTZ  default: now()
  updated_at      TIMESTAMPTZ  default: now()
```

---

### `projects`
A logical grouping for one developer's app. One user can own many projects.

```sql
projects
  id              UUID         PK  default: gen_random_uuid()
  name            TEXT         NOT NULL
  owner_id        UUID         FK → users.id  NOT NULL
  mode            TEXT         NOT NULL  -- 'live' | 'test' (schema default 'live', but
                                          -- ProjectsService.createProject() always passes
                                          -- 'test' explicitly — every project created through
                                          -- the API starts in test mode; there's no schema-level
                                          -- default enforcing this, just app-level convention)
  default_channels TEXT[]      -- no schema default; ProjectsService.createProject() always
                                -- passes ['inapp'] explicitly, same pattern as `mode` above
  created_at      TIMESTAMPTZ  default: now()
  updated_at      TIMESTAMPTZ  default: now()

INDEX: projects(owner_id)
Deleting a project cascades: team_members, api_keys, templates, notifications,
user_preferences, pending_digest_items for that project are all deleted too
(every FK below is `onDelete: Cascade` except `Project.owner` and
`Notification.template`, which is optional and left untouched).
```

---

### `team_members`
Users who have been invited to collaborate on a project.

```sql
team_members
  id          UUID         PK  default: gen_random_uuid()
  project_id  UUID         FK → projects.id  NOT NULL
  user_id     UUID         FK → users.id  NOT NULL
  role        TEXT         NOT NULL  default: 'member'  -- 'owner' | 'member'
  created_at  TIMESTAMPTZ  default: now()

UNIQUE: (project_id, user_id)
INDEX: team_members(project_id)
```

---

### `api_keys`
API keys used by developers to authenticate their server-side calls.

```sql
api_keys
  id              UUID         PK  default: gen_random_uuid()
  project_id      UUID         FK → projects.id  NOT NULL
  name            TEXT         NOT NULL           -- human label e.g. "Production"
  key_hash        TEXT         UNIQUE NOT NULL    -- SHA-256 of full key (never store plaintext)
  key_prefix      TEXT         NOT NULL           -- first 12 chars e.g. "nfy_live_xxxx" for display
  last_used_at    TIMESTAMPTZ
  expires_at      TIMESTAMPTZ                     -- NULL = no expiry
  revoked_at      TIMESTAMPTZ                     -- NULL = active
  created_at      TIMESTAMPTZ  default: now()

INDEX: api_keys(project_id)
INDEX: api_keys(key_hash)   -- hot path: auth lookup
```

> Full key is returned ONCE at creation. Never stored. Only the hash is kept.

---

### `templates`
Reusable notification templates with variable interpolation.

```sql
templates
  id              UUID         PK  default: gen_random_uuid()
  project_id      UUID         FK → projects.id  NOT NULL
  name            TEXT         NOT NULL           -- internal name e.g. "welcome-email"
  type            TEXT         NOT NULL           -- matches notification type e.g. "user.welcome"

  -- Email content
  email_subject   TEXT                            -- "Welcome to {{appName}}, {{firstName}}!"
  email_html      TEXT                            -- HTML body with {{variable}} placeholders
  email_text      TEXT                            -- Plain text fallback

  -- In-app content
  inapp_title     TEXT                            -- "You have a new message"
  inapp_body      TEXT                            -- "{{senderName}} sent you a message"
  inapp_action_url TEXT                           -- optional CTA link

  created_at      TIMESTAMPTZ  default: now()
  updated_at      TIMESTAMPTZ  default: now()

UNIQUE: (project_id, name)
INDEX: templates(project_id)
```

---

### `notifications`
Every notification sent through Notifyre. One record = one send() call from the developer.

```sql
notifications
  id                UUID         PK  default: gen_random_uuid()
  project_id        UUID         FK → projects.id  NOT NULL
  user_id           TEXT         NOT NULL           -- opaque string from developer's system
  type              TEXT         NOT NULL           -- e.g. "user.welcome", "order.shipped"
  template_id       UUID         FK → templates.id  NULL (null if inline content)
  idempotency_key   TEXT         NOT NULL
  data              JSONB        NOT NULL           -- template variables or inline content
  channels_resolved TEXT[]       NOT NULL           -- channels actually attempted e.g. ['email', 'inapp']
  status            TEXT         NOT NULL           -- QUEUED | SENDING | DELIVERED | PARTIALLY_DELIVERED | FAILED
  scheduled_at      TIMESTAMPTZ                     -- NULL = sent immediately; implemented Phase 3
                                                     --   (2026-08-17) via BullMQ's own `delay` job
                                                     --   option, not a separate scheduler process
  read_at           TIMESTAMPTZ                     -- NULL = unread; set by the 'mark_read' WS event
  created_at        TIMESTAMPTZ  default: now()
  updated_at        TIMESTAMPTZ  default: now()

UNIQUE: (project_id, idempotency_key)
INDEX: notifications(project_id, created_at DESC)  -- list/analytics queries
INDEX: notifications(project_id, user_id)          -- user-level queries
INDEX: notifications(status)                        -- filtering
```

---

### `delivery_logs`
Audit trail of every state transition for every notification per channel.
This is the most written-to table — optimized for append.

```sql
delivery_logs
  id              UUID         PK  default: gen_random_uuid()
  notification_id UUID         FK → notifications.id  NOT NULL
  project_id      UUID         NOT NULL               -- denormalized for query performance
  channel         TEXT         NOT NULL               -- 'email' | 'inapp' | 'push' | 'sms'
  status          TEXT         NOT NULL               -- QUEUED | SENDING | DELIVERED | FAILED | BOUNCED
  provider        TEXT                                -- 'resend' | 'socket' | 'fcm' | 'twilio'
  provider_msg_id TEXT                                -- provider's message ID for tracking
  error_code      TEXT                                -- provider error code on failure
  error_message   TEXT                                -- human-readable error
  attempt         INTEGER      default: 1             -- retry attempt number
  duration_ms     INTEGER                             -- provider call latency
  created_at      TIMESTAMPTZ  default: now()

INDEX: delivery_logs(notification_id)
INDEX: delivery_logs(project_id, created_at DESC)  -- analytics queries
INDEX: delivery_logs(project_id, channel, status)  -- stats aggregations
```

---

### `user_preferences`
Per-user, per-notification-type channel preferences. Consulted by routing service before every send.

```sql
user_preferences
  id                UUID         PK  default: gen_random_uuid()
  project_id        UUID         FK → projects.id  NOT NULL
  user_id           TEXT         NOT NULL           -- developer's user ID (opaque string)
  notification_type TEXT         NOT NULL           -- 'user.welcome' | '*' for global
  channel           TEXT         NOT NULL           -- 'email' | 'inapp' | 'push' | 'sms'
  enabled           BOOLEAN      NOT NULL  default: true
  frequency         TEXT         NOT NULL  default: 'INSTANT'  -- INSTANT | DIGEST; added Phase 3
  created_at        TIMESTAMPTZ  default: now()
  updated_at        TIMESTAMPTZ  default: now()

UNIQUE: (project_id, user_id, notification_type, channel)
INDEX: user_preferences(project_id, user_id)  -- routing service lookup (hot path, also cached in Redis)
```

---

### `pending_digest_items`
One row per individual notification event whose channel resolved to `frequency: DIGEST` instead of
sending immediately. Added Phase 3 (2026-08-17) — not in the original Phase 0 design.

```sql
pending_digest_items
  id                UUID         PK  default: gen_random_uuid()
  project_id        UUID         FK → projects.id  NOT NULL
  user_id           TEXT         NOT NULL
  notification_type TEXT         NOT NULL
  channel           TEXT         NOT NULL           -- grouping is per channel, not just per type —
                                                     -- a digest summary has to go out over one
                                                     -- specific channel (see docs/decision-log.md)
  notification_id   UUID         FK → notifications.id  NOT NULL  -- the original, individual event
  data              JSONB        NOT NULL           -- copy of that notification's data payload
  created_at        TIMESTAMPTZ  default: now()
  processed_at      TIMESTAMPTZ                     -- NULL = not yet folded into a digest summary

INDEX: pending_digest_items(project_id, user_id, notification_type, channel, processed_at)
  -- DigestWorker's per-group fetch, and the once-per-boot sweep for orphaned items
  -- (WHERE processed_at IS NULL)
```

---

## Prisma Schema (Source of Truth)

```prisma
// packages/database/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id            String   @id @default(uuid())
  email         String   @unique
  name          String
  passwordHash  String   @map("password_hash")
  emailVerified Boolean  @default(false) @map("email_verified")
  createdAt     DateTime @default(now()) @map("created_at")
  updatedAt     DateTime @updatedAt @map("updated_at")

  ownedProjects Project[]    @relation("ProjectOwner")
  teamMembers   TeamMember[]

  @@map("users")
}

model Project {
  id              String   @id @default(uuid())
  name            String
  ownerId         String   @map("owner_id")
  mode            String   @default("live")
  defaultChannels String[] @map("default_channels")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  owner              User                @relation("ProjectOwner", fields: [ownerId], references: [id])
  apiKeys            ApiKey[]
  templates          Template[]
  notifications      Notification[]
  teamMembers        TeamMember[]
  userPreferences    UserPreference[]
  pendingDigestItems PendingDigestItem[]

  @@index([ownerId])
  @@map("projects")
}

model TeamMember {
  id        String   @id @default(uuid())
  projectId String   @map("project_id")
  userId    String   @map("user_id")
  role      String   @default("member")
  createdAt DateTime @default(now()) @map("created_at")

  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([projectId, userId])
  @@index([projectId])
  @@map("team_members")
}

model ApiKey {
  id         String    @id @default(uuid())
  projectId  String    @map("project_id")
  name       String
  keyHash    String    @unique @map("key_hash")
  keyPrefix  String    @map("key_prefix")
  lastUsedAt DateTime? @map("last_used_at")
  expiresAt  DateTime? @map("expires_at")
  revokedAt  DateTime? @map("revoked_at")
  createdAt  DateTime  @default(now()) @map("created_at")

  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)

  @@index([projectId])
  @@index([keyHash])
  @@map("api_keys")
}

model Template {
  id             String   @id @default(uuid())
  projectId      String   @map("project_id")
  name           String
  type           String
  emailSubject   String?  @map("email_subject")
  emailHtml      String?  @map("email_html")
  emailText      String?  @map("email_text")
  inappTitle     String?  @map("inapp_title")
  inappBody      String?  @map("inapp_body")
  inappActionUrl String?  @map("inapp_action_url")
  createdAt      DateTime @default(now()) @map("created_at")
  updatedAt      DateTime @updatedAt @map("updated_at")

  project       Project        @relation(fields: [projectId], references: [id], onDelete: Cascade)
  notifications Notification[]

  @@unique([projectId, name])
  @@index([projectId])
  @@map("templates")
}

model Notification {
  id               String    @id @default(uuid())
  projectId        String    @map("project_id")
  userId           String    @map("user_id")
  type             String
  templateId       String?   @map("template_id")
  idempotencyKey   String    @map("idempotency_key")
  data             Json
  channelsResolved String[]  @map("channels_resolved")
  status           String    @default("QUEUED")
  scheduledAt      DateTime? @map("scheduled_at")
  readAt           DateTime? @map("read_at")
  createdAt        DateTime  @default(now()) @map("created_at")
  updatedAt        DateTime  @updatedAt @map("updated_at")

  project            Project             @relation(fields: [projectId], references: [id], onDelete: Cascade)
  template           Template?           @relation(fields: [templateId], references: [id])
  deliveryLogs       DeliveryLog[]
  pendingDigestItems PendingDigestItem[]

  @@unique([projectId, idempotencyKey])
  @@index([projectId, createdAt(sort: Desc)])
  @@index([projectId, userId])
  @@index([status])
  @@map("notifications")
}

model DeliveryLog {
  id             String   @id @default(uuid())
  notificationId String   @map("notification_id")
  projectId      String   @map("project_id")
  channel        String
  status         String
  provider       String?
  providerMsgId  String?  @map("provider_msg_id")
  errorCode      String?  @map("error_code")
  errorMessage   String?  @map("error_message")
  attempt        Int      @default(1)
  durationMs     Int?     @map("duration_ms")
  createdAt      DateTime @default(now()) @map("created_at")

  notification Notification @relation(fields: [notificationId], references: [id], onDelete: Cascade)

  @@index([notificationId])
  @@index([projectId, createdAt(sort: Desc)])
  @@index([projectId, channel, status])
  @@map("delivery_logs")
}

model UserPreference {
  id               String   @id @default(uuid())
  projectId        String   @map("project_id")
  userId           String   @map("user_id")
  notificationType String   @map("notification_type")
  channel          String
  enabled          Boolean  @default(true)
  frequency        String   @default("INSTANT") // INSTANT | DIGEST
  createdAt        DateTime @default(now()) @map("created_at")
  updatedAt        DateTime @updatedAt @map("updated_at")

  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)

  @@unique([projectId, userId, notificationType, channel])
  @@index([projectId, userId])
  @@map("user_preferences")
}

model PendingDigestItem {
  id               String    @id @default(uuid())
  projectId        String    @map("project_id")
  userId           String    @map("user_id")
  notificationType String    @map("notification_type")
  channel          String
  notificationId   String    @map("notification_id")
  data             Json
  createdAt        DateTime  @default(now()) @map("created_at")
  processedAt      DateTime? @map("processed_at")

  project      Project      @relation(fields: [projectId], references: [id], onDelete: Cascade)
  notification Notification @relation(fields: [notificationId], references: [id], onDelete: Cascade)

  @@index([projectId, userId, notificationType, channel, processedAt])
  @@map("pending_digest_items")
}
```
