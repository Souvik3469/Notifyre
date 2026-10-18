# Notifyre UI redesign — design

**Date:** 2026-10-18
**Scope:** `apps/dashboard` — the public landing page, the shared design token layer, and the seven UI primitives the app screens are built from.

---

## Intent and why

Notifyre is finished software: Phases 0–3 complete, deployed, tested. What it does not have is a surface that reflects that. The landing page is built from stock Tailwind defaults — the slate/indigo palette, `system-ui` as the only typeface, no type scale, every feature in an identical rounded card — which is the visual signature of a template, not a product.

This matters because of what the page is for. Notifyre is the flagship piece in a portfolio aimed at senior SWE roles; the landing page is the screenshot that goes in a portfolio site, a cold email, and a LinkedIn post. A reviewer gives it a few seconds. Right now those seconds say "tutorial project." The engineering underneath deserves better than that, and nothing about the engineering needs to change to fix it.

The redesign is therefore judged on one question: **does a staff engineer looking at this for three seconds believe a real product is behind it?**

## Goals

1. A landing page that reads as a shipped commercial developer tool, distinct enough not to be mistaken for the Linear/Vercel template everyone else uses.
2. One design system — tokens, type scale, elevation, spacing — shared by the landing page and the app, so clicking "Go to dashboard" does not break the illusion.
3. The dashboard's screens visibly lifted by inheriting that system, with the two most screenshot-worthy screens (analytics, notifications list) hand-finished.
4. Light and dark both first-class, on the landing page as well as in the app. The theme toggle stays where it is on both surfaces, and neither mode is a second-class inherit — see Tokens for what the light landing page actually requires.

## Non-goals

- No new product features, API changes, or backend work. This is presentation only.
- No redesign of `apps/widget`. It is embedded in other people's products and inherits their styling by design.
- Not every dashboard screen hand-finished. The rest inherit the token and primitive changes and are checked for regressions, nothing more.
- `src/routes/create-project-page.tsx` is not referenced by `App.tsx` and is unreachable. It is out of scope — leave it alone; deciding its fate is a separate cleanup.
- No new runtime dependencies for animation (Framer Motion and similar). CSS and inline SVG are sufficient for what is specified here. Self-hosted font packages are not covered by this — see Type below.

## Anti-goals — what would make this a failure even if it shipped

- **A beautiful landing page in front of an unchanged dashboard.** The click-through is the moment the portfolio story either holds or collapses. A landing page that outclasses the app is worse than leaving both plain.
- **Decoration that outruns the product.** Gradient washes, glow, floating 3D shapes, abstract "AI" imagery. Every visual element must encode something true about how Notifyre works.
- **Claims the product cannot back.** No invented customer logos, no fake testimonials, no uptime or volume figures that are not real. The page may show realistic *example* delivery data, clearly framed as an example; it may not imply production traffic that does not exist.
- **Breaking the test suite as collateral.** 34 dashboard tests pass today. They stay passing, and copy changes that invalidate an assertion are updated deliberately, not deleted.
- **A gimmick that does not survive every screen.** Any device adopted into the system has to still look right on the Preferences screen, which is a form.
- **Losing product surface to make room for design.** The current page states six concrete capabilities. The redesign adds sections; it does not trade claims for whitespace.

## The decided direction

Three directions were mocked as standalone pages and reviewed (`~/Desktop/notifyre-design-mockups/`: `a-fanout.html`, `b-deliverylog.html`, `c-blueprint.html`). The chosen approach is **A as the base system, with C's annotated schematic adopted for one section.**

The reasoning, recorded because it constrains later decisions:

- **A (dark, hairline, no shadows) is the base** because the dashboard already ships a dark theme, and the system has to carry across both surfaces. A light blueprint landing page in front of a dark app would have forced a rewrite of one or the other.
- **C was not chosen as the base** despite being the most distinctive picture: its hero is a schematic rather than a product, and for this page's job "this person ships products" beats "this person draws architecture." The grid-paper aesthetic also does not survive the every-screen test above.
- **C's annotated schematic is adopted** as the "How it works" section, redrawn on the dark canvas. It is the one place the page spends boldness, and it is the element that demonstrates the author understands the system they built.
- **B's delivery log is adopted** as a lower proof band, not as the hero. Visible retries and suppressed duplicates are the most credible thing in any of the three mockups.

### Tokens

Replace the slate/indigo defaults in `src/index.css`. Both modes are defined; the dark mode is the canonical one and the light mode is a true peer, not an afterthought.

Dark: a true black canvas (`#000000`) with a raised panel (`#0B0E13`) and hairline borders (`#1C212B`). Separation comes from borders, never from drop shadows — this is the single most important rule in the system and the main thing that distinguishes it from the stock Tailwind card look.

Light: a white canvas with near-black ink (`#10131A`) and a cool hairline rule. Same structural rules, inverted.

**The landing page supports both themes.** The theme toggle stays in the landing nav and `use-theme` keeps its existing `'system'` default, so a visitor on a light-mode OS gets a light landing page — and that page must be designed, not merely inherited.

Direction A is dark by construction, so the light rendering is a genuine design task, not a token swap. Three elements need a deliberate light form:

- **The hero fan-out.** Cyan `#3BE0FF` on white fails contrast badly. The light rendering darkens the signal accent (a deeper blue in the `#0B6E8F`–`#0B5FBE` range) and the channel colours alongside it, keeping the three hues distinguishable from each other *and* legible on white. The wires become a warm-neutral hairline rather than glowing.
- **The annotated schematic.** Leader lines and annotation text need their own light-mode values; the C mockup's `#C2410C` annotation colour on a pale sheet is a proven starting point.
- **The delivery-log proof band.** Direction B is already the light answer to this — its white treatment with state-coloured chips ports directly.

Dark remains canonical: it is the reference rendering, the one used for portfolio screenshots, and the one to resolve ties toward. Light must be of equal quality, not merely functional. Both renderings are contrast-verified independently — passing AA in dark says nothing about the light pair.

Builder's note: implement this through the token layer wherever possible so the two renderings do not become two parallel copies of the markup that drift. The SVG artwork should read its colours from CSS custom properties (`fill="var(--signal)"`) rather than hardcoded hex, so one set of shapes serves both modes.

Accent: signal cyan (`#3BE0FF`) as the primary. Channel colours are **semantic, not decorative** — in-app violet (`#C77DFF`) and digest amber (`#FFD166`) appear only where a channel is actually being identified, and nowhere else. Delivery-state colours (queued grey, sending amber, delivered green, failed red) are a separate semantic set and must keep sufficient contrast in both modes.

Builder's call: exact light-mode hex values and the contrast-checked variants of the state colours. Every foreground/background pair in the system must reach WCAG AA (4.5:1 for body text, 3:1 for large text and UI boundaries) in both modes — verify, do not assume.

### Type

Two families, clearly distinct:
- **Inter Tight** for display and UI. Tight negative tracking on headlines (around `-0.035em`), which is what makes large type read as designed rather than default.
- **JetBrains Mono** for every developer-facing string: endpoints, IDs, timestamps, latencies, code, status chips.

Self-host both rather than loading from a CDN — the app is already a Vite build, and a webfont CDN call on a page whose whole argument is "we run infrastructure properly" is a bad look. Use the `@fontsource/inter-tight` and `@fontsource/jetbrains-mono` packages: the "no new runtime dependencies" constraint is aimed at animation and UI libraries that ship JS to the browser, and these emit only woff2 files through Vite. Ship a deliberately small set of weights — Inter Tight 400/500/600 and JetBrains Mono 400 — with `font-display: swap`, latin subset only. Define an explicit type scale rather than scattering ad-hoc Tailwind sizes.

### Landing page structure

In order: nav → hero → "what happens between the call and the inbox" → annotated schematic → delivery-log proof band → features → code → final CTA → footer.

The four-stage band ("what happens between the call and the inbox" — queue, dedup, route, track) is a *pipeline* summary and is **not** a replacement for the features section. All six existing product claims — real-time in-app bell, preference-aware routing, dedup and rate limiting, digest batching, delivery analytics, multi-project — survive, in a features section after the proof band. Nav anchors are updated to match the new section ids; `#features` and `#how-it-works` as they stand will no longer resolve.

The hero is the animated fan-out: one API call node on the left, three curved wires, a pulse travelling each one, each endpoint lighting as its pulse lands. **One orchestrated page-load moment, and no other non-user-triggered motion on the page.** Scattered fade-and-slide-up section reveals are exactly the generated-page tell this is trying to avoid. `prefers-reduced-motion` renders the final state immediately.

The schematic section is C's drawing redrawn dark: the delivery path (API call → queue → dedup → preferences → fan-out), with leader lines annotating what happens where — "returns before anything sends", "a repeat stops here", "asked before sending".

**No latency or volume figures anywhere on the page.** The mockups carried "p50 48 ms" and per-endpoint millisecond readouts; these were illustrative and are not measured, so they come out. Annotations are phrased qualitatively instead. This is a direct application of the anti-goal above, and it also means nothing on the page can be undercut by an interviewer asking "where does that number come from?" Example delivery rows (`usr_123`, `order.shipped`) stay — synthetic identifiers are self-evidently examples — but the delivery-log band carries a visible "Example data" label, and its summary strip shows no invented totals or uptime percentages.

### Dashboard

One token layer, then the seven primitives in `src/components/ui/` rebuilt against it. The primitives are already cleanly token-driven — `button.tsx`, `card.tsx`, `badge.tsx` and `input.tsx` all consume `--accent`, `--border`, `--surface` and friends rather than hardcoded colours — so most of the lift propagates from `index.css` plus small primitive edits. Two specific primitive changes are required, because they are where the stock look is hardcoded:

- `card.tsx` drops `shadow-sm` (borders carry separation now).
- `badge.tsx` replaces its `bg-green-100 / text-green-700` Tailwind-palette variants with the semantic state tokens, and the fully-rounded pill becomes a small-radius chip.

Hand-finish **analytics** and **notifications list** only. The remaining screens inherit and are regression-checked.

"Hand-finished" permits restructuring, not just re-skinning:

- **Analytics** — its fixed `grid-cols-4` breaks at mobile and must become responsive. The API already returns `byChannel` (`api-types.ts:125`) and nothing displays it; add a channel breakdown using the semantic channel colours. This is the screen where those colours earn their place in the app rather than only on the landing page. Recharts is re-themed here.
- **Notifications list** — re-skin against the new primitives, replace the status pills with the new state chips, and make the table work at mobile width.

"Regression-checked" on the inherited screens means **no worse than today**. Pre-existing mobile breakages on those screens are out of scope; note them, do not fix them in this pass.

## Constraints

- **Stack as-is:** React 19, Vite, Tailwind v4 (CSS-first `@theme inline`), Recharts, lucide-react. No new runtime dependencies beyond the two font packages.
- **Auth-aware CTAs must survive.** The landing page renders different CTAs for logged-in and logged-out visitors, and this is deliberate regression coverage for a real past bug — see the comment in `src/routes/landing-page.spec.tsx`. That behaviour is not optional.
- **The existing tests assert exact accessible link names:** `Log in`, `Get started`, `Get started free`, `Go to dashboard`. The mockups used different copy ("Start free", "Get an API key"). Pick the final copy deliberately and update the assertions in the same commit; do not weaken or delete the auth-state tests to accommodate new wording.
- **No class-name assertions exist** anywhere in the suite, so styling changes are safe from that angle.
- **Recharts must be re-themed**, not left on its defaults — axis, grid, tooltip and series colours all come from the new tokens. A default-styled chart on the analytics page would undo the work on that screen.
- Keyboard focus stays visible throughout; the current `focus-visible:ring-accent` treatment is retained and must remain visible against the black canvas.
- Responsive to mobile. The hero SVG and the schematic both need a legible small-screen form — reflowing the schematic vertically is acceptable and probably necessary.

## Left to the builder

- Exact light-mode palette values and contrast-verified state colours.
- The type scale's specific steps.
- How the schematic reflows on mobile.
- Whether the delivery-log proof band is static markup or cycles through rows (if it animates, it counts against the one-motion-moment rule and the hero animation wins — static is the safe default).
- Final CTA copy, and the matching test updates.
- Component decomposition: the landing page is currently one 339-line file with all sections as local components, and splitting it is reasonable but not required.

## Verification

- `npm run test` in `apps/dashboard` passes (34 tests), with any changed assertions deliberately updated.
- `npm run build` and `npm run lint` clean.
- Both themes checked on every routed screen for regressions, not just the two hand-finished ones. The routed set is: landing, login/signup, status, notifications, notification detail, templates, template form (create and edit), preferences, analytics, settings.
- Landing page checked at mobile width for layout breaks and horizontal scroll, in both themes.
- Contrast pairs verified against WCAG AA rather than eyeballed.
