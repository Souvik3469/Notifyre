const CODE_SNIPPET = `import { Notifyre } from '@notifyre/sdk'

const notifyre = new Notifyre({ apiKey: process.env.NOTIFYRE_API_KEY })

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  channels: ['email', 'inapp'],
  data: { orderNumber: '#1234' },
})`

export function CodeSection() {
  return (
    <section className="border-t border-border">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-[0.85fr_1.15fr] md:py-20">
        <div>
          <h2 className="max-w-[18ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
            Your backend already knows how to do this
          </h2>
          <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
            No queue to provision, no socket server to keep alive. Install the SDK and send from
            any backend — dedup, retries and delivery tracking come with it.
          </p>
        </div>

        <pre className="overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-surface p-6 font-mono text-[13px] leading-relaxed text-foreground">
          <code>{CODE_SNIPPET}</code>
        </pre>
      </div>
    </section>
  )
}
