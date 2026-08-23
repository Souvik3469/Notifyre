# Changelog

All notable changes to `@notifyre/api` and `@notifyre/dashboard` are documented here. These two
apps are versioned and tagged together (see `docs/decision-log.md` for the rationale) — a change
to either one bumps both and gets one shared tag.

`packages/sdk` is versioned and released independently (npm-published) and is not covered by this
file or by these tags.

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
