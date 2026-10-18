import { Link } from 'react-router-dom'
import { Bell, BarChart3, Layers, ShieldCheck, SlidersHorizontal, FolderKanban, ArrowRight, Check } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { LandingNav } from './landing/nav'
import { Hero } from './landing/hero'
import { Card, buttonVariants } from '@/components/ui'

const FEATURES = [
  {
    icon: Bell,
    title: 'Real-time in-app bell',
    description:
      'A WebSocket-powered notification bell your customers embed with one <script> tag — no polling, no missed events.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Preference-aware routing',
    description:
      'Per-user, per-channel, per-type rules decide where a notification goes — and whether it goes instantly or in a digest.',
  },
  {
    icon: ShieldCheck,
    title: 'Dedup & rate limiting built in',
    description:
      'Idempotency keys stop duplicate sends at the door. Redis-backed limits protect every project from noisy neighbors.',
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

const STEPS = [
  { title: 'Get an API key', description: 'Sign up and create a project — a key is issued immediately.' },
  { title: 'Send a notification', description: 'One call to the SDK or REST API, from any backend.' },
  { title: 'We route it', description: 'Preferences, dedup, and rate limits are checked before anything sends.' },
  { title: 'It arrives', description: 'Live in the in-app bell, or delivered by email — tracked either way.' },
]

const CODE_SNIPPET = `import { Notifyre } from '@notifyre/sdk'

const notifyre = new Notifyre({ apiKey: process.env.NOTIFYRE_API_KEY })

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  channels: ['email', 'inapp'],
  data: { orderNumber: '#1234' },
})`






function CodeSection() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-20">
      <div className="grid gap-10 md:grid-cols-2 md:items-center">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-foreground">
            Three lines to your first notification
          </h2>
          <p className="mt-4 text-muted-foreground">
            No queues to provision, no WebSocket server to run. Send from any backend with the
            Node.js SDK, and Notifyre handles the rest — dedup, retries, and delivery tracking
            included.
          </p>
        </div>
        <Card className="overflow-hidden bg-[#0d1117] p-0 dark:bg-black/40">
          <pre className="overflow-x-auto p-5 text-sm leading-relaxed">
            <code className="font-mono text-slate-200">{CODE_SNIPPET}</code>
          </pre>
        </Card>
      </div>
    </section>
  )
}

function Features() {
  return (
    <section id="features" className="border-t border-border bg-muted/30 py-20">
      <div className="mx-auto max-w-6xl px-6">
        <h2 className="max-w-lg text-3xl font-semibold tracking-tight text-foreground">
          Everything a notification system needs, none of it to build yourself.
        </h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title} className="p-6">
              <feature.icon className="h-5 w-5 text-accent" />
              <h3 className="mt-4 text-base font-semibold text-foreground">{feature.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{feature.description}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="how-it-works" className="mx-auto max-w-6xl px-6 py-20">
      <h2 className="text-3xl font-semibold tracking-tight text-foreground">How it works</h2>
      <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, index) => (
          <div key={step.title}>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
              {index + 1}
            </span>
            <h3 className="mt-4 text-base font-semibold text-foreground">{step.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{step.description}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function FinalCta() {
  const { user } = useAuth()

  return (
    <section className="border-t border-border bg-muted/30 py-20">
      <div className="mx-auto max-w-2xl px-6 text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-foreground">
          {user ? 'Pick up right where you left off.' : 'Ready to ship real-time notifications?'}
        </h2>
        <p className="mt-4 text-muted-foreground">
          {user
            ? 'Your projects, API keys, and delivery logs are waiting in the dashboard.'
            : 'Create a project and get an API key in under a minute.'}
        </p>
        <div className="mt-8 flex justify-center">
          <Link to={user ? '/notifications' : '/login'} className={buttonVariants({ size: 'md' })}>
            {user ? 'Go to dashboard' : 'Get started free'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {!user && (
          <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {['Free to start', 'No credit card required', 'Test mode by default'].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-accent" />
                {item}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 sm:flex-row">
        <span className="text-sm font-semibold text-foreground">Notifyre</span>
        <p className="text-sm text-muted-foreground">Notification infrastructure, as a service.</p>
        <Link to="/status" className="text-sm text-muted-foreground hover:text-foreground">
          System status
        </Link>
      </div>
    </footer>
  )
}

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <LandingNav />
      <Hero />
      <CodeSection />
      <Features />
      <HowItWorks />
      <FinalCta />
      <Footer />
    </div>
  )
}
