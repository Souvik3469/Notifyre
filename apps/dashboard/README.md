# @notifyre/dashboard

The customer control plane and the public landing page: a Vite + React 19 + React Router 7 SPA
(not Next.js). Signed-in users manage projects and API keys, browse notifications and their
delivery timelines, edit templates, set end-user preferences and read analytics. The landing page
at `/` and the status page at `/status` are public.

Live at [`notifyre.vercel.app`](https://notifyre.vercel.app). It also serves the widget bundle,
[`/notifyre-widget.js`](https://notifyre.vercel.app/notifyre-widget.js), committed into `public/`.

## Run it

Start `apps/api` first (see the [development guide](../../docs/development.md#setup)); the dev server proxies
`/api/*` to it, so the session cookie works without any CORS setup.

```bash
npm run dev           # http://localhost:3000
npm test              # 131 Vitest tests (jsdom)
npm run build         # tsc -b + vite build
```

## Where things live

- `src/routes/` — one file per screen; `src/routes/landing/` holds the landing page's sections
- `src/components/ui/` — the shared UI kit, built on the design tokens in `src/index.css`
- `src/hooks/` — TanStack Query hooks, one per API resource, plus auth and theme
- `src/lib/api-client.ts` — the axios instance (`withCredentials`, redirects to `/login` on 401)

After changing `apps/widget`, rebuild it and copy `dist/notifyre-widget.js` into `public/` — Vercel
doesn't build the widget itself ([`docs/deployment.md`](../../docs/deployment.md), section 4).
