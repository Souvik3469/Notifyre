# Notifyre UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dashboard's stock Tailwind look with a deliberate design system — new tokens, two self-hosted typefaces, rebuilt primitives — and rebuild the landing page around an animated fan-out hero and an annotated delivery schematic, in both light and dark.

**Architecture:** Everything flows from one token layer in `src/index.css`. The seven primitives in `src/components/ui/` already consume those tokens, so most of the app lifts for free once the tokens change; two primitives (`card`, `badge`) have the stock look hardcoded and are rebuilt. The landing page is then reassembled section by section, with all SVG artwork reading colours from CSS custom properties so one set of shapes serves both themes. Analytics and notifications are hand-finished last, on top of the finished primitives.

**Tech Stack:** React 19, Vite 8, Tailwind v4 (CSS-first `@theme inline`), Recharts 2, lucide-react, Vitest + Testing Library, `@fontsource/inter-tight`, `@fontsource/jetbrains-mono`.

**Spec:** `docs/superpowers/specs/2026-10-18-notifyre-ui-redesign-design.md`

## Global Constraints

- All work is inside `apps/dashboard`. No API, backend, or `apps/widget` changes.
- No new runtime dependencies except `@fontsource/inter-tight` and `@fontsource/jetbrains-mono`. No animation libraries.
- Separation comes from borders, never drop shadows. No `shadow-*` utilities anywhere in the new work.
- Dark canvas `#000000`, panel `#0B0E13`, hairline `#1C212B`, signal accent `#3BE0FF`. Light canvas `#FFFFFF`, ink `#10131A`. Channel colours are semantic only: in-app `#C77DFF`, digest `#FFD166` (dark values; light variants per Task 1).
- Every foreground/background pair reaches WCAG AA — 4.5:1 body text, 3:1 large text and UI boundaries — **verified independently in both themes**.
- **No latency, volume, uptime or percentage figures anywhere on the landing page.** Annotations are qualitative. Example rows use synthetic ids (`usr_123`) and the delivery-log band carries a visible "Example data" label.
- Exactly one non-user-triggered motion moment on the landing page: the hero fan-out on load. No section scroll reveals. `prefers-reduced-motion` renders final state immediately.
- Font weights limited to Inter Tight 400/500/600 and JetBrains Mono 400, latin subset, `font-display: swap`.
- `src/routes/create-project-page.tsx` is unrouted and out of scope — do not modify it.
- Commits are authored by the repo owner with plain conventional-commit messages. **Do not add Claude co-author or attribution lines.**
- Work on a branch, not `main`.

## Review Focus

Five things the spec requires but no task's happy-path test would catch. Each has a test assigned to the task that owns the code.

1. **Light-mode contrast silently fails.** `#3BE0FF` on white is roughly 1.7:1 — unreadable. A token swap that passes in dark can ship a broken light theme. → Task 1 contrast test, run over both themes' token sets.
2. **SVG artwork hardcodes hex and never recolours.** The mockups use literal `#3BE0FF` in `fill`/`stroke`. Ported as-is, the hero stays dark-theme-coloured on a white page. → Task 3 test asserting no literal hex in the hero SVG's colour attributes.
3. **Auth-state CTAs break on copy change.** The existing spec file pins exact link names (`Log in`, `Get started`, `Get started free`, `Go to dashboard`) as regression coverage for a real past bug. New copy silently breaks it. → Task 5 updates both assertions deliberately; the logged-in/logged-out distinction must still be exercised.
4. **Unknown status values fall through to nothing.** `STATUS_VARIANTS` is a partial `Record<string, …>`; the API can return a status the map lacks. → Task 7 test for an unmapped status rendering a neutral chip, not a blank cell or a crash.
5. **Analytics `byChannel` is empty or has one channel.** A new project has no traffic; the breakdown must render an empty state rather than an empty chart frame or `NaN` percentages. → Task 6 tests for both the empty and single-channel cases.

---

## File Structure

**Token and type layer**
- Modify: `src/index.css` — all colour tokens, type scale, font faces, motion rules
- Modify: `package.json` — two font dependencies
- Create: `src/lib/contrast.ts` — contrast-ratio helper used only by tests
- Create: `src/lib/tokens.ts` — token hex values as typed constants, so tests and SVG defaults share one source
- Create: `src/lib/tokens.spec.ts` — the AA contrast gate

**Primitives** (`src/components/ui/`)
- Modify: `card.tsx`, `badge.tsx`, `button.tsx`, `input.tsx`, `table.tsx`, `select.tsx`
- Create: `status-chip.tsx` — the delivery-state chip, used by both the landing proof band and the notifications table
- Create: `status-chip.spec.tsx`

**Landing page** — split from the current 339-line single file
- Create: `src/routes/landing/` containing `nav.tsx`, `hero.tsx`, `pipeline-band.tsx`, `schematic.tsx`, `proof-band.tsx`, `features.tsx`, `code-section.tsx`, `final-cta.tsx`, `footer.tsx`
- Modify: `src/routes/landing-page.tsx` — becomes composition only
- Create: `src/routes/landing/hero.spec.tsx`, `src/routes/landing/schematic.spec.tsx`
- Modify: `src/routes/landing-page.spec.tsx`

**Hand-finished screens**
- Modify: `src/routes/analytics-page.tsx`, `src/routes/notifications-page.tsx`
- Create: `src/routes/analytics-page.spec.tsx`, `src/routes/notifications-page.spec.tsx`

---

## Task 1: Token layer, type scale, and the contrast gate

**Files:**
- Create: `src/lib/tokens.ts`, `src/lib/contrast.ts`, `src/lib/tokens.spec.ts`
- Modify: `src/index.css`, `package.json`

**Interfaces:**
- Produces: `tokens.ts` exports `DARK_TOKENS` and `LIGHT_TOKENS`, both `Record<TokenName, string>` of hex values, where `TokenName` is a union covering `background | foreground | surface | muted | mutedForeground | border | accent | accentHover | accentForeground | channelEmail | channelInapp | channelDigest | stateQueued | stateSending | stateDelivered | stateFailed`. `contrast.ts` exports `contrastRatio(hexA: string, hexB: string): number`.
- Later tasks read colours through CSS custom properties, not by importing `tokens.ts`. The module exists so the gate has something to assert on.

- [ ] **Step 1: Write the failing contrast test** in `src/lib/tokens.spec.ts`

Assert `contrastRatio` against two known pairs first (`#000000`/`#FFFFFF` → 21, `#FFFFFF`/`#FFFFFF` → 1), then table-drive the real gate: for each of `DARK_TOKENS` and `LIGHT_TOKENS`, assert `foreground` vs `background` ≥ 4.5, `mutedForeground` vs `background` ≥ 4.5, `mutedForeground` vs `surface` ≥ 4.5, `accent` vs `background` ≥ 3, `accentForeground` vs `accent` ≥ 4.5, `border` vs `background` ≥ 1.5, and each of the four `state*` and three `channel*` colours vs both `background` and `surface` ≥ 3.

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- tokens` in `apps/dashboard`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `contrastRatio(hexA: string, hexB: string): number`** in `src/lib/contrast.ts`

WCAG 2.x relative luminance: expand 3-digit hex, sRGB channel to [0,1], linearise with the 0.03928 threshold and 2.4 gamma, weight 0.2126/0.7152/0.0722, then `(lighter + 0.05) / (darker + 0.05)`.

- [ ] **Step 4: Implement `DARK_TOKENS` and `LIGHT_TOKENS`** in `src/lib/tokens.ts`

Dark values are pinned by the spec. Light values are yours to choose subject to the gate — note that the spec expects the signal accent to darken substantially in light mode (around `#0B6E8F`–`#0B5FBE`) and the channel colours to darken alongside it while staying mutually distinguishable. Iterate against the test until it passes; do not relax a threshold to make a colour fit.

- [ ] **Step 5: Run the gate until green**

Run: `npm test -- tokens`. Expected: PASS.

- [ ] **Step 6: Install the fonts**

Run: `npm i @fontsource/inter-tight @fontsource/jetbrains-mono` in `apps/dashboard`. Import only the four weights named in Global Constraints from `src/main.tsx`.

- [ ] **Step 7: Rewrite the token blocks in `src/index.css`**

Replace the `:root` and `.dark` custom-property blocks with the values from `tokens.ts`, keeping the existing `@theme inline` mapping shape and adding entries for the new channel and state tokens. Set `--font-sans` to Inter Tight and `--font-mono` to JetBrains Mono and point `body` at the sans stack. Add an explicit type scale as custom properties. Add a global `@media (prefers-reduced-motion: reduce)` rule that disables animations and transitions.

- [ ] **Step 8: Verify the app still builds and nothing regressed**

Run: `npm run build && npm run lint && npm test`. Expected: build and lint clean, all tests pass (34 existing + the new gate).

- [ ] **Step 9: Commit**

```bash
git add src/index.css src/lib/tokens.ts src/lib/contrast.ts src/lib/tokens.spec.ts src/main.tsx package.json package-lock.json
git commit -m "feat(dashboard): new design tokens, type scale, and WCAG contrast gate"
```

---

## Task 2: Rebuild the UI primitives

**Files:**
- Modify: `src/components/ui/card.tsx`, `badge.tsx`, `button.tsx`, `input.tsx`, `table.tsx`, `select.tsx`
- Create: `src/components/ui/status-chip.tsx`, `src/components/ui/status-chip.spec.tsx`
- Modify: `src/components/ui/index.ts`

**Interfaces:**
- Consumes: the CSS custom properties from Task 1.
- Produces: `StatusChip` with props `{ status: string; className?: string }`, exported from `src/components/ui/index.ts`. It maps the four known delivery states plus `partially_delivered` to state colours and **falls back to the neutral treatment for any unrecognised status, rendering the raw string**. `Badge` keeps its existing `BadgeVariant` union and props so call sites do not change.

- [ ] **Step 1: Write the failing `StatusChip` test** in `status-chip.spec.tsx`

Three cases: a known status (`delivered`) renders its text and carries the delivered state styling; an unknown status (`"teleported"`) renders that text and does not throw; an empty string renders without crashing.

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- status-chip`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `StatusChip`** in `src/components/ui/status-chip.tsx`

Small-radius chip (not a pill), JetBrains Mono, a filled dot plus the status text, state colour from the tokens, hairline border. Keep the lookup a `Record<string, …>` with an explicit neutral default.

- [ ] **Step 4: Run it green**

Run: `npm test -- status-chip`. Expected: PASS.

- [ ] **Step 5: Rebuild `card.tsx` and `badge.tsx`**

`Card`: drop `shadow-sm`, keep the border. `Badge`: replace every `bg-green-100 / text-green-700`-style Tailwind-palette class with the semantic state tokens from Task 1, and change `rounded-full` to the system's small radius. Do not change either component's props.

- [ ] **Step 6: Align the remaining four primitives**

`button.tsx`, `input.tsx`, `table.tsx`, `select.tsx`: update radii, border treatment and focus rings to the new system. The focus ring must stay clearly visible against the black canvas — check it there specifically. Props unchanged.

- [ ] **Step 7: Export `StatusChip`** from `src/components/ui/index.ts`.

- [ ] **Step 8: Verify nothing regressed**

Run: `npm run lint && npm test`. Expected: clean, all tests pass.

- [ ] **Step 9: Commit**

```bash
git add src/components/ui
git commit -m "feat(dashboard): rebuild UI primitives on the new token system"
```

---

## Task 3: Landing nav and the fan-out hero

**Files:**
- Create: `src/routes/landing/nav.tsx`, `src/routes/landing/hero.tsx`, `src/routes/landing/hero.spec.tsx`
- Modify: `src/routes/landing-page.tsx`
- Reference: `~/Desktop/notifyre-design-mockups/a-fanout.html`

**Interfaces:**
- Consumes: `useAuth`, `useTheme`, `buttonVariants` — all as used by the current `landing-page.tsx`.
- Produces: `<LandingNav />` and `<Hero />`, both default-exported-free named exports.

- [ ] **Step 1: Write the failing hero test** in `hero.spec.tsx`

Two assertions. First: the hero renders an element with an accessible name describing the fan-out (`getByRole('img', { name: /fan|route|channel/i })`). Second — the Review Focus #2 gate — query every `fill` and `stroke` attribute on the hero's SVG descendants and assert none matches `/^#[0-9a-fA-F]{3,8}$/`; colours must come through `var(--…)` so the artwork recolours with the theme.

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- hero`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `<LandingNav />`** in `nav.tsx`

Port the nav from the mockup: wordmark with signal dot, links, auth-aware right side. **Keep the theme toggle** — the landing page supports both themes. Preserve the existing auth-aware CTA behaviour exactly; copy changes land in Task 5.

- [ ] **Step 4: Implement `<Hero />`** in `hero.tsx`

Port the mockup's headline, lede, CTA row and the fan-out SVG: one source node, three curved wires, a pulse travelling each, three endpoints that fade in as their pulse lands. Every colour as `var(--…)`. Drop the mockup's `p50 48 ms` endpoint line and the per-endpoint millisecond readouts — no figures (Global Constraints). Endpoint sublabels become qualitative (`delivered`, `live`, `batched`). Animation via CSS `stroke-dashoffset` only; respect the reduced-motion rule from Task 1.

- [ ] **Step 5: Wire both into `landing-page.tsx`**, replacing the existing `Nav` and `Hero` local components.

- [ ] **Step 6: Run the tests**

Run: `npm test -- hero landing-page`. Expected: PASS, including the existing auth-state tests, which must still pass unchanged at this point.

- [ ] **Step 7: Check it in a browser, both themes**

Run the dev server, load `/`, toggle light and dark. Confirm the animation plays once, the wires and endpoints are legible in both, and the layout holds at 375px wide.

- [ ] **Step 8: Commit**

```bash
git add src/routes/landing src/routes/landing-page.tsx
git commit -m "feat(dashboard): new landing nav and animated fan-out hero"
```

---

## Task 4: Pipeline band and the annotated schematic

**Files:**
- Create: `src/routes/landing/pipeline-band.tsx`, `src/routes/landing/schematic.tsx`, `src/routes/landing/schematic.spec.tsx`
- Modify: `src/routes/landing-page.tsx`
- Reference: `~/Desktop/notifyre-design-mockups/c-blueprint.html` for the drawing, `a-fanout.html` for the four-stage band

**Interfaces:**
- Produces: `<PipelineBand />`, `<Schematic />`.

- [ ] **Step 1: Write the failing schematic test** in `schematic.spec.tsx`

Assert the drawing has an accessible description of the delivery path; assert the three qualitative annotations are present (`/returns before anything sends/i`, `/a repeat stops here/i`, `/asked before sending/i`); and assert **no digit-plus-unit figure appears** in the rendered text — a regex for `/\d+\s*(ms|%)/` must find nothing. That last one is the Global Constraints no-figures rule made enforceable.

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- schematic`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `<PipelineBand />`**

The four-stage strip — queue, dedup, route, track — as one bordered panel divided by hairlines, not four separate shadowed cards. Mono stage keys in the signal accent.

- [ ] **Step 4: Implement `<Schematic />`**

Port C's drawing to the token colours: stage boxes, flow arrows, and the three leader-line annotations. Colours via `var(--…)`. Give the `<svg>` a `role="img"` and an `aria-label` describing the path in words, since the information is otherwise visual only.

- [ ] **Step 5: Make it reflow on mobile**

Below the layout's small breakpoint the horizontal drawing is unreadable. Render a stacked vertical form of the same stages and annotations instead — the spec explicitly permits this.

- [ ] **Step 6: Wire both into `landing-page.tsx`** after the hero.

- [ ] **Step 7: Run the tests and check both themes at 375px and desktop**

Run: `npm test -- schematic`. Expected: PASS. Then verify in a browser.

- [ ] **Step 8: Commit**

```bash
git add src/routes/landing src/routes/landing-page.tsx
git commit -m "feat(dashboard): pipeline band and annotated delivery schematic"
```

---

## Task 5: Proof band, features, code, CTA, footer — and the copy decision

**Files:**
- Create: `src/routes/landing/proof-band.tsx`, `features.tsx`, `code-section.tsx`, `final-cta.tsx`, `footer.tsx`
- Modify: `src/routes/landing-page.tsx`, `src/routes/landing-page.spec.tsx`
- Reference: `~/Desktop/notifyre-design-mockups/b-deliverylog.html` for the proof band

**Interfaces:**
- Consumes: `StatusChip` from Task 2, `useAuth`.
- Produces: the five section components; `landing-page.tsx` ends as composition only.

- [ ] **Step 1: Update `landing-page.spec.tsx` for the final CTA copy**

Decide the final CTA wording first, then change the four pinned link names in both existing tests to match. **Keep both tests and both auth states** — the logged-out test must still assert a login link pointing at `/login` and the absence of any dashboard link, and the logged-in test the reverse. This is Review Focus #3; the point is that the distinction survives, not the exact strings.

- [ ] **Step 2: Run them and watch them fail**

Run: `npm test -- landing-page`. Expected: FAIL on the renamed links.

- [ ] **Step 3: Implement `<ProofBand />`**

The delivery log from mockup B, in the new tokens, using `StatusChip` for the status column. Include the rows that make the argument — a suppressed duplicate and a retry. Carry a visible **"Example data"** label, and no totals, percentages or latency column (Global Constraints).

- [ ] **Step 4: Implement `<Features />`**

All six existing product claims from the current `FEATURES` array, kept verbatim unless the copy improves: real-time in-app bell, preference-aware routing, dedup and rate limiting, digest batching, delivery analytics, multi-project. Lay them out on a shared bordered grid rather than six separately-bordered shadowed cards.

- [ ] **Step 5: Implement `<CodeSection />`, `<FinalCta />`, `<Footer />`**

Port from the current `landing-page.tsx`, restyled. `FinalCta` keeps its auth-aware copy branch. The code block uses JetBrains Mono and the token colours.

- [ ] **Step 6: Update the nav anchors**

`#features` and `#how-it-works` no longer resolve. Point the nav at the new section ids and give those sections matching `id` attributes.

- [ ] **Step 7: Reduce `landing-page.tsx` to composition**

Nav → Hero → PipelineBand → Schematic → ProofBand → Features → CodeSection → FinalCta → Footer.

- [ ] **Step 8: Run the full suite**

Run: `npm test && npm run lint && npm run build`. Expected: all pass.

- [ ] **Step 9: Commit**

```bash
git add src/routes/landing src/routes/landing-page.tsx src/routes/landing-page.spec.tsx
git commit -m "feat(dashboard): rebuild remaining landing sections on the new system"
```

---

## Task 6: Hand-finish the analytics screen

**Files:**
- Modify: `src/routes/analytics-page.tsx`
- Create: `src/routes/analytics-page.spec.tsx`

**Interfaces:**
- Consumes: `useAnalyticsOverview()` → `AnalyticsOverview` with `totals` and `byChannel: Record<string, ChannelTotals>` (`src/lib/api-types.ts:116`); `useAnalyticsTimeseries('day')`; `Card`, `StatusChip`.

- [ ] **Step 1: Write the failing tests** in `analytics-page.spec.tsx`

Mock `@/lib/api-client` as the existing specs do. Four cases, the last two being Review Focus #5: totals render; a two-channel `byChannel` renders both channel names with their counts; **an empty `byChannel` renders an explicit empty state and no `NaN`**; **a single-channel `byChannel` renders that one channel** without dividing by zero. Assert on `queryByText(/NaN/)` being null in the empty case.

- [ ] **Step 2: Run them and watch them fail**

Run: `npm test -- analytics`. Expected: FAIL.

- [ ] **Step 3: Make the stat grid responsive**

Replace the fixed `grid-cols-4` with a responsive grid that stacks at mobile and reaches four columns at desktop. Restyle `StatCard` against the new tokens — and drop the `uppercase tracking-wide` label treatment, which the design direction rejects.

- [ ] **Step 4: Add the channel breakdown**

A new section rendering `overview.data.byChannel`, one row per channel, using the semantic channel colours from Task 1 — this is the screen where those tokens earn their place. Show sent/delivered/failed per channel. Handle the empty case with a short empty state in the interface's voice.

- [ ] **Step 5: Re-theme the Recharts chart**

Axis, grid, tooltip and series colours all from the new tokens. Replace the hardcoded `#ef4444` on the failed series with the `stateFailed` token. Verify the chart is legible in both themes — this is the single most common place a default-styled component undoes a redesign.

- [ ] **Step 6: Run the tests green**

Run: `npm test -- analytics`. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/routes/analytics-page.tsx src/routes/analytics-page.spec.tsx
git commit -m "feat(dashboard): hand-finish analytics with a channel breakdown"
```

---

## Task 7: Hand-finish the notifications list

**Files:**
- Modify: `src/routes/notifications-page.tsx`
- Create: `src/routes/notifications-page.spec.tsx`

**Interfaces:**
- Consumes: `useNotifications`, `StatusChip` from Task 2, `Table` family, `Input`.

- [ ] **Step 1: Write the failing tests** in `notifications-page.spec.tsx`

Three cases: rows render with user, type and status; the empty state renders when `data.data` is `[]`; and — Review Focus #4 — **a notification whose `status` is not in the known set renders that status as a neutral chip** rather than a blank cell or a thrown error.

- [ ] **Step 2: Run them and watch them fail**

Run: `npm test -- notifications-page`. Expected: FAIL.

- [ ] **Step 3: Replace `Badge` with `StatusChip`**

Delete the local `STATUS_VARIANTS` map; `StatusChip` owns that mapping and its neutral fallback now.

- [ ] **Step 4: Restyle the table and make it work at mobile width**

New token treatment, mono for ids and timestamps. At narrow widths either let the table scroll horizontally within its container or collapse rows to a stacked form — either satisfies the spec, pick one and apply it consistently.

- [ ] **Step 5: Run the tests green**

Run: `npm test -- notifications-page`. Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/routes/notifications-page.tsx src/routes/notifications-page.spec.tsx
git commit -m "feat(dashboard): hand-finish the notifications list"
```

---

## Task 8: Regression sweep and verification

**Files:** none created; fixes land in whichever file regressed.

- [ ] **Step 1: Run the full suite**

Run: `npm test && npm run lint && npm run build` in `apps/dashboard`. Expected: all green. Record the test count — it should be 34 originals (with Task 5's assertions updated) plus the new specs.

- [ ] **Step 2: Walk every routed screen in both themes**

Landing, login/signup, status, notifications, notification detail, templates, template form (create and edit), preferences, analytics, settings. The bar is **no worse than today** — note pre-existing mobile breakages on inherit-only screens, do not fix them here.

- [ ] **Step 3: Check the landing page at 375px in both themes**

No horizontal scroll, no layout breaks, the schematic in its stacked form, the hero legible.

- [ ] **Step 4: Verify the motion rules**

Exactly one animation on load. Enable "Reduce motion" at the OS level, reload, confirm the hero renders its final state immediately with nothing animating.

- [ ] **Step 5: Verify keyboard focus against the black canvas**

Tab through the landing page and one app screen. Every interactive element shows a visible focus ring in both themes.

- [ ] **Step 6: Re-run the contrast gate and spot-check live**

Run: `npm test -- tokens`. Then sample a few real rendered pairs with browser devtools — the gate checks the token table, not what the components actually composed.

- [ ] **Step 7: Commit any fixes**

```bash
git add -A
git commit -m "fix(dashboard): regressions found in the redesign sweep"
```

---

## Self-Review Notes

- **Spec coverage:** tokens and type → Task 1; primitives → Task 2; landing structure (all nine sections) → Tasks 3–5; dual-theme SVG → Tasks 3–4; no-figures rule → enforced by tests in Tasks 3–4; features section retained → Task 5; analytics and notifications hand-finish → Tasks 6–7; verification checklist → Task 8. The spec's "builder's call" items (light hexes, type scale steps, schematic mobile reflow, static vs cycling proof band, CTA copy, decomposition) are left open in the steps that need them, as intended.
- **Proportion:** the plan is longer than the spec but carries no component bodies — only signatures, test assertions and the values the spec pins. The SVG artwork is referenced to the mockup files rather than transcribed, which is where the bulk would otherwise have gone.
