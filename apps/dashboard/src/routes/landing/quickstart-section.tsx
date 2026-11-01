import { useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy } from 'lucide-react'
import { cn } from '@/lib/cn'

/**
 * How to use it, one building block at a time — the step list on the left
 * picks which example the code panel shows.
 *
 * Every snippet is checked against the real surface: packages/sdk's
 * `new Notifyre(apiKey, options?)`, the send DTO's required idempotencyKey,
 * the in-app provider's `inappTitle`/`inappBody` data fields, and the widget's
 * `NotifyreWidget.initNotifyre`. The SDK and widget default to the live API, so
 * only the cURL example names its URL.
 *
 * No example passes `channels`: an explicit list skips preference routing
 * entirely, which would contradict the preferences step.
 */

const API_URL = 'https://notifyre-api.onrender.com'

interface Snippet {
  label: string
  code: string
}

interface Step {
  id: string
  title: string
  summary: string
  note: string
  snippets: Snippet[]
}

const STEPS: Step[] = [
  {
    id: 'key',
    title: 'Get an API key',
    summary: 'Create a project; Settings issues its key.',
    note: 'The key is shown once and stored only as a hash. Keep it on your server — it never goes to the browser.',
    snippets: [
      {
        label: '.env',
        code: `# Settings → API keys → Create key
NOTIFYRE_API_KEY=nfy_live_…`,
      },
    ],
  },
  {
    id: 'send',
    title: 'Send a notification',
    summary: 'One call from your backend.',
    note: 'The call returns 202 as soon as the job is queued. Reusing an idempotency key within 24 hours returns the original notification instead of sending again.',
    snippets: [
      {
        label: 'Node.js',
        code: `import { Notifyre } from '@notifyre/sdk'

const notifyre = new Notifyre(process.env.NOTIFYRE_API_KEY)

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  idempotencyKey: 'order-1234-shipped',
  data: {
    inappTitle: 'Your order has shipped',
    inappBody: 'Order #1234 is on its way.',
  },
})
// → { notificationId, status: 'queued', duplicate: false, … }`,
      },
      {
        label: 'cURL',
        code: `curl -X POST ${API_URL}/v1/notifications \\
  -H "Authorization: Bearer $NOTIFYRE_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "userId": "usr_123",
    "type": "order.shipped",
    "idempotencyKey": "order-1234-shipped",
    "data": {
      "inappTitle": "Your order has shipped",
      "inappBody": "Order #1234 is on its way."
    }
  }'`,
      },
    ],
  },
  {
    id: 'bell',
    title: 'Add the bell to your app',
    summary: 'A script tag and a per-user token.',
    note: 'Your server mints a short-lived token for the signed-in user; the bell uses it to open a WebSocket and receives notifications live, with a built-in preferences panel.',
    snippets: [
      {
        label: 'Your server',
        code: `// Mint a token for whoever is signed in
app.get('/notifyre-token', async (req, res) => {
  const { token } = await notifyre.widget.mintToken(req.user.id)
  res.json({ token })
})`,
      },
      {
        label: 'Your page',
        code: `<script src="https://notifyre.vercel.app/notifyre-widget.js"></script>
<script>
  fetch('/notifyre-token')
    .then((res) => res.json())
    .then(({ token }) =>
      NotifyreWidget.initNotifyre({
        userId: currentUser.id,
        token,
      }),
    )
</script>`,
      },
    ],
  },
  {
    id: 'preferences',
    title: 'Respect preferences',
    summary: 'Per user, per type, per channel.',
    note: "Rules are checked on every send. A rule for a specific type beats the '*' wildcard; no rule means enabled. DIGEST batches matching notifications into one periodic summary.",
    snippets: [
      {
        label: 'Node.js',
        code: `await notifyre.preferences.set('usr_123', [
  // batch mentions into a periodic summary
  {
    notificationType: 'comment.mention',
    channel: 'inapp',
    enabled: true,
    frequency: 'DIGEST',
  },
  // never show promotions
  { notificationType: 'promo.offer', channel: 'inapp', enabled: false },
])`,
      },
    ],
  },
  {
    id: 'templates',
    title: 'Reuse content with templates',
    summary: 'Write the copy once, fill it per send.',
    note: 'Variables are HTML-escaped when rendered, and a link is only kept if it is http(s).',
    snippets: [
      {
        label: 'Node.js',
        code: `const template = await notifyre.templates.create({
  name: 'Order shipped',
  type: 'order.shipped',
  inapp: {
    title: 'Order {{orderNumber}} shipped',
    body: 'Arriving {{eta}}.',
    actionUrl: 'https://shop.example.com/orders/{{orderNumber}}',
  },
})

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  idempotencyKey: 'order-1234-shipped',
  templateId: template.id,
  data: { orderNumber: '1234', eta: 'Thursday' },
})`,
      },
    ],
  },
  {
    id: 'track',
    title: 'Check it arrived',
    summary: 'Status and every delivery attempt.',
    note: 'The same history is in the dashboard’s Notifications view, with totals under Analytics.',
    snippets: [
      {
        label: 'Node.js',
        code: `const n = await notifyre.notifications.get(notificationId)

n.status
// 'queued' | 'sending' | 'delivered' | 'partially_delivered' | 'failed'

n.deliveryTimeline
// one entry per channel attempt, with the error if it failed`,
      },
    ],
  },
]

/** Arrow-key movement within a tablist, per the WAI-ARIA tabs pattern. */
function nextIndex(key: string, current: number, count: number, vertical: boolean): number | null {
  const back = vertical ? 'ArrowUp' : 'ArrowLeft'
  const forward = vertical ? 'ArrowDown' : 'ArrowRight'
  if (key === back) return (current - 1 + count) % count
  if (key === forward) return (current + 1) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

function focusTab(event: KeyboardEvent<HTMLElement>, index: number) {
  const tabs = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')
  tabs[index]?.focus()
}

function CopyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard can be blocked (insecure context, permissions); the code is still selectable.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? 'Copied' : 'Copy code'}
      className="rounded-[var(--radius-chip)] p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )
}

function CodePanel({ step }: { step: Step }) {
  const [active, setActive] = useState(0)
  const snippet = step.snippets[Math.min(active, step.snippets.length - 1)]

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = nextIndex(event.key, active, step.snippets.length, false)
    if (next === null) return
    event.preventDefault()
    setActive(next)
    focusTab(event, next)
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted px-2 py-1.5">
        <div role="tablist" aria-label={`${step.title} examples`} className="flex gap-1" onKeyDown={onKeyDown}>
          {step.snippets.map((s, i) => (
            <button
              key={s.label}
              type="button"
              role="tab"
              aria-selected={i === active}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              className={cn(
                'rounded-[var(--radius-chip)] px-2.5 py-1 font-mono text-xs',
                i === active ? 'bg-background text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <CopyButton code={snippet.code} />
      </div>
      <pre className="overflow-x-auto bg-surface p-5 font-mono text-[13px] leading-relaxed text-foreground">
        <code>{snippet.code}</code>
      </pre>
      <p className="border-t border-border px-5 py-3 text-sm leading-relaxed text-muted-foreground">{step.note}</p>
    </div>
  )
}

export function QuickstartSection() {
  const [active, setActive] = useState(0)
  const step = STEPS[active]

  function onKeyDown(event: KeyboardEvent<HTMLOListElement>) {
    const next = nextIndex(event.key, active, STEPS.length, true)
    if (next === null) return
    event.preventDefault()
    setActive(next)
    focusTab(event, next)
  }

  return (
    <section id="quickstart" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-8">
          <h2 className="max-w-[20ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
            From API key to delivered, step by step
          </h2>
          <p className="max-w-[38ch] text-sm leading-relaxed text-muted-foreground">
            Three steps to your first notification in the bell. The rest you add when you need it.
          </p>
        </div>

        <div className="grid gap-8 md:grid-cols-[0.8fr_1.2fr]">
          <ol role="tablist" aria-orientation="vertical" aria-label="Quickstart steps" className="space-y-1" onKeyDown={onKeyDown}>
            {STEPS.map((s, i) => (
              <li key={s.id} role="presentation">
                <button
                  type="button"
                  role="tab"
                  id={`quickstart-tab-${s.id}`}
                  aria-selected={i === active}
                  aria-controls="quickstart-panel"
                  tabIndex={i === active ? 0 : -1}
                  onClick={() => setActive(i)}
                  className={cn(
                    'flex w-full gap-4 rounded-[var(--radius-panel)] border px-4 py-3 text-left',
                    i === active ? 'border-border bg-surface' : 'border-transparent hover:bg-muted',
                  )}
                >
                  <span className={cn('font-mono text-xs leading-6', i === active ? 'text-accent' : 'text-muted-foreground')}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span>
                    <span className="block text-[15px] font-semibold tracking-tight text-foreground">{s.title}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{s.summary}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <div id="quickstart-panel" role="tabpanel" aria-labelledby={`quickstart-tab-${step.id}`}>
            {/* keyed so each step opens on its first snippet */}
            <CodePanel key={step.id} step={step} />
            {step.id === 'key' && (
              <Link to="/login" className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
                Create a free project →
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
