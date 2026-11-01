import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { buttonVariants } from '@/components/ui'

/**
 * The page's one non-user-triggered motion moment: a notification leaves the API
 * node and pulses out along three wires, each endpoint lighting as its pulse
 * arrives.
 *
 * Every colour is a CSS custom property so the drawing re-themes with the page —
 * `hero.spec.tsx` fails if a literal hex creeps back in. The keyframes live in
 * index.css beside the reduced-motion rule that governs them.
 *
 * Each pulse path carries `pathLength="100"`, which normalises the dash maths
 * regardless of the path's real length: with `stroke-dasharray: 8 100`, a
 * dashoffset of 116 parks the dash just before the start and 8 parks it on the
 * endpoint, so every pulse arrives together however long its wire is.
 */

const WIRES = [
  {
    d: 'M152 200 C 250 200, 250 70, 370 70',
    colour: 'var(--channel-email)',
    pulseDelay: '0.3s',
    landDelay: '1.35s',
  },
  {
    d: 'M152 200 L 370 200',
    colour: 'var(--channel-inapp)',
    pulseDelay: '0.45s',
    landDelay: '1.5s',
  },
  {
    d: 'M152 200 C 250 200, 250 330, 370 330',
    colour: 'var(--channel-digest)',
    pulseDelay: '0.6s',
    landDelay: '1.65s',
  },
]

const ENDPOINTS = [
  { y: 38, title: 'Email', sub: 'delivered' },
  { y: 168, title: 'In-app bell', sub: 'live' },
  { y: 298, title: 'Digest', sub: 'batched' },
]

function FanOutDrawing() {
  return (
    <svg
      viewBox="0 0 560 400"
      className="hidden h-auto w-full overflow-visible md:block"
      role="img"
      aria-label="One API call fanning out to three channels: email, the in-app bell, and a batched digest"
    >
      <rect x="0" y="168" width="152" height="64" rx="10" fill="var(--surface)" stroke="var(--border)" />
      <text x="18" y="194" className="font-mono text-[11px]" fill="var(--muted-foreground)">
        notifications.send
      </text>
      <text x="18" y="215" className="text-[13px] font-medium" fill="var(--foreground)">
        order.shipped
      </text>
      <circle cx="152" cy="200" r="4" fill="var(--accent)" />

      {WIRES.map((wire) => (
        <g key={wire.d}>
          <path d={wire.d} fill="none" stroke="var(--border)" strokeWidth="1.5" />
          <path
            d={wire.d}
            pathLength="100"
            className="nf-pulse"
            stroke={wire.colour}
            style={{ animationDelay: wire.pulseDelay }}
          />
        </g>
      ))}

      {ENDPOINTS.map((endpoint, i) => (
        <g key={endpoint.title} className="nf-land" style={{ animationDelay: WIRES[i].landDelay }}>
          <rect x="370" y={endpoint.y} width="190" height="64" rx="10" fill="var(--surface)" stroke="var(--border)" />
          <circle cx="392" cy={endpoint.y + 32} r="3.5" fill={WIRES[i].colour} />
          <text x="408" y={endpoint.y + 28} className="text-[13px] font-medium" fill="var(--foreground)">
            {endpoint.title}
          </text>
          <text x="408" y={endpoint.y + 46} className="font-mono text-[11px]" fill="var(--muted-foreground)">
            {endpoint.sub}
          </text>
        </g>
      ))}
    </svg>
  )
}

/**
 * Below md the drawing would render its labels at roughly 7px. The same content
 * as a list instead — one API call at the top, the three destinations under it.
 */
function FanOutList() {
  return (
    <div className="md:hidden">
      <div className="rounded-[var(--radius-panel)] border border-border bg-surface px-4 py-3">
        <p className="font-mono text-xs text-muted-foreground">notifications.send</p>
        <p className="text-sm font-medium text-foreground">order.shipped</p>
      </div>
      <ul className="mt-2 border-l border-border pl-4">
        {ENDPOINTS.map((endpoint, i) => (
          <li key={endpoint.title} className="flex items-center gap-2.5 py-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: WIRES[i].colour }}
              aria-hidden
            />
            <span className="text-sm font-medium text-foreground">{endpoint.title}</span>
            <span className="font-mono text-xs text-muted-foreground">{endpoint.sub}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Hero() {
  const { user } = useAuth()

  return (
    <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-[0.9fr_1.1fr] md:py-24">
      <div>
        <h1 className="max-w-[11ch] text-4xl leading-[1.02] font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-5xl">
          One call in. Every channel out.
        </h1>
        <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-muted-foreground">
          Notifyre takes a single API call and decides where it belongs — email, in-app, or
          tomorrow's digest — honouring each person's preferences, deduplicating repeats, and
          retrying what fails.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link to={user ? '/notifications' : '/login'} className={buttonVariants({ size: 'md' })}>
            {user ? 'Go to dashboard' : 'Get started free'}
            <ArrowRight className="h-4 w-4" />
          </Link>
          <a href="#pipeline" className="text-sm font-medium text-muted-foreground hover:text-foreground">
            See how it works
          </a>
        </div>
        <p className="mt-10 border-t border-border pt-4 font-mono text-xs text-muted-foreground">
          <span className="text-accent">POST</span> /v1/notifications
        </p>
      </div>

      <div className="w-full">
        <FanOutDrawing />
        <FanOutList />
      </div>
    </section>
  )
}
