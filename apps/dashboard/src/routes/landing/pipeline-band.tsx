/**
 * The four things that happen between the call and the inbox. One bordered panel
 * divided by hairlines — not four separate cards, which is the stock SaaS look
 * this design exists to get away from.
 */

const STAGES = [
  {
    key: 'queue',
    title: 'Accepted, then delivered',
    body: 'The call returns the moment the job is durable. Delivery happens behind it.',
  },
  {
    key: 'dedup',
    title: 'Sent once',
    body: 'An idempotency key stops the retry storm from becoming four identical emails.',
  },
  {
    key: 'route',
    title: 'Where they asked',
    body: 'Per-user, per-type, per-channel rules pick the destination — and whether it waits for a digest.',
  },
  {
    key: 'track',
    title: 'Every transition kept',
    body: 'Queued, sending, delivered, failed. Queryable, so "did it send?" has an answer.',
  },
]

export function PipelineBand() {
  return (
    <section id="pipeline" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-8">
          <h2 className="max-w-[18ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
            What happens between the call and the inbox
          </h2>
          <p className="max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
            Four things you would otherwise build, operate, and get paged for yourself.
          </p>
        </div>

        <div className="grid overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface sm:grid-cols-2 lg:grid-cols-4">
          {STAGES.map((stage) => (
            <div
              key={stage.key}
              className="border-b border-border px-5 py-6 last:border-b-0 sm:[&:nth-child(-n+2)]:border-b sm:[&:nth-child(n+3)]:border-b-0 sm:[&:nth-child(odd)]:border-r lg:border-r lg:border-b-0 lg:last:border-r-0 lg:[&:nth-child(-n+2)]:border-b-0 lg:[&:nth-child(n+3)]:border-b-0"
            >
              <p className="mb-3 font-mono text-xs text-accent">{stage.key}</p>
              <h3 className="text-[15px] font-semibold tracking-tight text-foreground">{stage.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{stage.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
