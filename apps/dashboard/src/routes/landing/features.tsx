import { Bell, BarChart3, Layers, ShieldCheck, SlidersHorizontal, FolderKanban } from 'lucide-react'

/**
 * The six capabilities, on one shared bordered grid rather than six separately
 * bordered cards — the card-kit look is what this design exists to get away from.
 */

const FEATURES = [
  {
    icon: Bell,
    title: 'Real-time in-app bell',
    description:
      'A WebSocket-powered notification bell your customers embed with one script tag — no polling, no missed events.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Preference-aware routing',
    description:
      'Per-user, per-channel, per-type rules decide where a notification goes — and whether it goes instantly or in a digest.',
  },
  {
    icon: ShieldCheck,
    title: 'Dedup and rate limiting built in',
    description:
      'Idempotency keys stop duplicate sends at the door. Redis-backed limits protect every project from noisy neighbours.',
  },
  {
    icon: Layers,
    title: 'Digest batching',
    description:
      'Bundle a burst of individual notifications into one periodic summary instead of flooding an inbox.',
  },
  {
    icon: BarChart3,
    title: 'Delivery analytics',
    description:
      'Every state transition — queued, sending, delivered, failed — logged and queryable from day one.',
  },
  {
    icon: FolderKanban,
    title: 'Multi-project, one account',
    description:
      'Run separate API keys and delivery settings for every app you ship, switchable from a single dashboard.',
  },
]

export function Features() {
  return (
    <section id="features" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <h2 className="max-w-[22ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
          Everything a notification system needs, none of it to build yourself
        </h2>

        <div className="mt-12 grid overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="border-b border-border px-5 py-6 last:border-b-0 sm:border-r sm:max-lg:[&:nth-child(2n)]:border-r-0 sm:max-lg:[&:nth-last-child(-n+2)]:border-b-0 lg:[&:nth-child(3n)]:border-r-0 lg:[&:nth-last-child(-n+3)]:border-b-0"
            >
              <feature.icon className="h-5 w-5 text-accent" aria-hidden />
              <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-foreground">
                {feature.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
