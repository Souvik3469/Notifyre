import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { buttonVariants } from '@/components/ui'

/**
 * The page's one non-user-triggered motion moment: a notification leaves the API
 * node and pulses out along three wires, each endpoint lighting as its pulse
 * lands. Every colour is a CSS custom property so the drawing re-themes with the
 * page — `hero.spec.tsx` fails the build if a literal hex creeps back in.
 *
 * Reduced motion is handled globally in index.css, which collapses the animation
 * to its final frame.
 */
function FanOut() {
  return (
    <div className="w-full">
      <style>{`
        @keyframes notifyre-travel { to { stroke-dashoffset: 0; } }
        @keyframes notifyre-land { to { opacity: 1; } }
        .nf-pulse {
          fill: none;
          stroke-width: 2;
          stroke-linecap: round;
          stroke-dasharray: 26 460;
          stroke-dashoffset: 486;
          animation: notifyre-travel 1.5s cubic-bezier(.4,0,.2,1) forwards;
        }
        .nf-land { opacity: 0; animation: notifyre-land .4s ease forwards; }
      `}</style>
      <svg
        viewBox="0 0 560 400"
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label="One API call fanning out to three channels: email, the in-app bell, and a batched digest"
      >
        <rect
          x="0"
          y="168"
          width="152"
          height="64"
          rx="10"
          fill="var(--surface)"
          stroke="var(--border)"
        />
        <text x="18" y="194" className="font-mono text-[11px]" fill="var(--muted-foreground)">
          notifications.send
        </text>
        <text x="18" y="215" className="text-[13px] font-medium" fill="var(--foreground)">
          order.shipped
        </text>
        <circle cx="152" cy="200" r="4" fill="var(--accent)" />

        {[
          { d: 'M152 200 C 250 200, 250 70, 370 70', colour: 'var(--channel-email)', delay: '.35s' },
          { d: 'M152 200 L 370 200', colour: 'var(--channel-inapp)', delay: '.5s' },
          { d: 'M152 200 C 250 200, 250 330, 370 330', colour: 'var(--channel-digest)', delay: '.65s' },
        ].map((wire) => (
          <g key={wire.d}>
            <path d={wire.d} fill="none" stroke="var(--border)" strokeWidth="1.5" />
            <path
              d={wire.d}
              className="nf-pulse"
              stroke={wire.colour}
              style={{ animationDelay: wire.delay }}
            />
          </g>
        ))}

        {[
          { y: 38, colour: 'var(--channel-email)', title: 'Email', sub: 'delivered', delay: '1.55s' },
          { y: 168, colour: 'var(--channel-inapp)', title: 'In-app bell', sub: 'live', delay: '1.7s' },
          { y: 298, colour: 'var(--channel-digest)', title: 'Digest', sub: 'batched', delay: '1.85s' },
        ].map((node) => (
          <g key={node.title} className="nf-land" style={{ animationDelay: node.delay }}>
            <rect
              x="370"
              y={node.y}
              width="190"
              height="64"
              rx="10"
              fill="var(--surface)"
              stroke="var(--border)"
            />
            <circle cx="392" cy={node.y + 32} r="3.5" fill={node.colour} />
            <text x="408" y={node.y + 28} className="text-[13px] font-medium" fill="var(--foreground)">
              {node.title}
            </text>
            <text x="408" y={node.y + 46} className="font-mono text-[11px]" fill="var(--muted-foreground)">
              {node.sub}
            </text>
          </g>
        ))}
      </svg>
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

      <FanOut />
    </section>
  )
}
