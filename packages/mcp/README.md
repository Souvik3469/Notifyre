# @notifyre/mcp

A stdio [Model Context Protocol](https://modelcontextprotocol.io) server that lets an LLM agent
send Notifyre notifications, check whether they were delivered, read and change end-user
notification preferences, inspect templates, and read delivery analytics — eight tools, built on
`@notifyre/sdk`.

- **Full tool reference** (schemas, every enum value, examples, error contract, exclusions):
  [`docs/mcp.md`](../../docs/mcp.md)
- **Why it is shaped this way** (and what the design got wrong before it was built):
  [`docs/decision-log.md`](../../docs/decision-log.md), 2026-10-27 entry

| Tool | Does |
|---|---|
| `send_notification` | Send to an end user (accepted for delivery, async; preferences always respected) |
| `get_notification` | Status + delivery timeline of one notification |
| `list_notifications` | Recent notifications, filterable, paginated |
| `get_user_preferences` | An end user's explicit channel rules |
| `update_user_preferences` | Change specific rules (a patch — other rules untouched) |
| `list_templates` | Discover template ids |
| `get_template` | Template content + the `{{variables}}` it needs |
| `get_analytics_overview` | Sent / delivered / failed totals over a period |

## Configuration

| Variable | Required | Example |
|---|---|---|
| `NOTIFYRE_API_KEY` | yes | `nfy_test_…` — a project API key |
| `NOTIFYRE_BASE_URL` | yes, no default | `http://localhost:3001/v1` (local API is on **3001**; 3000 is the dashboard) |

See [`.env.example`](.env.example). Bad or missing config fails at startup with a message on stderr.

## Local quickstart (fresh clone)

Requires Node 20+ and Docker Desktop running. From the repo root, in order:

```bash
npm install

# Env: one root .env, symlinked into the two packages that read it (all gitignored).
# .env.example's values work as-is locally: they point at the docker Postgres (localhost:5433) and
# Redis (localhost:6379), and the placeholder secrets are enough to boot. Nothing needs editing.
cp .env.example .env
ln -s ../../.env apps/api/.env
ln -s ../../.env packages/database/.env

docker compose up -d                 # Postgres on 5433, Redis on 6379; wait for "healthy" in `docker compose ps`
npm run db:generate                  # Prisma client
npm run db:migrate:deploy --workspace=@notifyre/database   # applies the committed migrations, never prompts or resets
npm run db:seed                      # prints: API Key (copy this, it will not be shown again): nfy_test_...
                                     #   ^ this is your NOTIFYRE_API_KEY. Re-running the seed issues a new
                                     #     one and invalidates the old one.

# Build the API, this server, and the workspace packages they import (@notifyre/database,
# @notifyre/types, @notifyre/sdk resolve from their dist/, so they must be built first;
# `npm run dev` in apps/api does not build them for you).
npx turbo run build --filter=@notifyre/api --filter=@notifyre/mcp

(cd apps/api && npm run dev)         # separate terminal; API on http://localhost:3001 (also runs the delivery worker)
curl -s http://localhost:3001/v1/status   # expect "status":"operational"
```

The server is now at `packages/mcp/dist/index.js`. The seeded project delivers on the `inapp`
channel only, and `.env.example`'s `RESEND_API_KEY` is a placeholder, so nothing you send locally
leaves your machine.

Then configure a client (below) with the key from the seed step and restart the client. Verified on
a fresh `git clone` on 2026-10-27, followed literally: `tools/list` returned the eight tools, and a
send reached `delivered`.

## Claude Desktop

Add to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`; Windows:
`%APPDATA%\Claude\`). The path must be absolute.

```json
{
  "mcpServers": {
    "notifyre": {
      "command": "node",
      "args": ["/absolute/path/to/Notifyre/packages/mcp/dist/index.js"],
      "env": {
        "NOTIFYRE_API_KEY": "nfy_test_replace_me",
        "NOTIFYRE_BASE_URL": "http://localhost:3001/v1"
      }
    }
  }
}
```

## Claude Code

```bash
claude mcp add notifyre \
  -e NOTIFYRE_API_KEY=nfy_test_replace_me \
  -e NOTIFYRE_BASE_URL=http://localhost:3001/v1 \
  -- node /absolute/path/to/Notifyre/packages/mcp/dist/index.js
```

Add `-s user` to make it available in every project rather than just the current one. Check it
with `claude mcp list`.

## Try it

Ask the agent something like: *"Tell user `demo-1` their build finished, then check it arrived."*
It should call `send_notification` with inline `inappTitle`/`inappBody`, then `get_notification`
once, and report `delivered`. Then: *"Turn off in-app notifications for `demo-2` and send them the
same message"* — the send is accepted, `get_notification` reports `failed` with no delivery
attempts, and the agent should tell you the user opted out rather than re-enabling it.

## Development

```bash
npm test --workspace=@notifyre/mcp     # jest; tools are driven through a real MCP client over an in-memory transport
npm run build --workspace=@notifyre/mcp
```

Known limitation: root `npm test` (turbo's `test` task) does not build dependencies first, so on a
fresh clone it fails here until `@notifyre/sdk` has been built (the quickstart's build step does it).

stdout is the JSON-RPC channel on stdio — never `console.log` in this package; use `src/logger.ts`
(stderr).
