import { StatusChip } from '@/components/ui'

/**
 * The delivery log, as the product's own argument: a suppressed duplicate and a
 * retry in progress are the two rows a sceptical engineer actually cares about.
 *
 * The rows are illustrative — synthetic recipient ids, and a visible label
 * saying so. No totals, latencies or uptime figures: nothing here is measured,
 * so nothing here is claimed.
 */

const ROWS = [
  { time: '14:02:11', type: 'order.shipped', user: 'usr_8f2a91', channel: 'Email', status: 'delivered' },
  { time: '14:02:11', type: 'order.shipped', user: 'usr_8f2a91', channel: 'In-app', status: 'delivered' },
  { time: '14:02:09', type: 'comment.mention', user: 'usr_41cc0e', channel: 'In-app', status: 'sending' },
  { time: '14:02:08', type: 'weekly.digest', user: 'usr_7b30d4', channel: 'Email', status: 'batched' },
  { time: '14:02:04', type: 'payment.received', user: 'usr_1a77f3', channel: 'Email', status: 'retrying' },
  { time: '14:02:01', type: 'order.shipped', user: 'usr_c04b18', channel: 'Email', status: 'suppressed' },
]

export function ProofBand() {
  return (
    <section className="border-t border-border">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-8">
          <h2 className="max-w-[20ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
            Know that it arrived
          </h2>
          <p className="max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
            Every state change is recorded, including the ones you would otherwise never hear
            about — a duplicate stopped, a retry in flight.
          </p>
        </div>

        <div className="overflow-hidden rounded-[var(--radius-panel)] border border-border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted px-4 py-3">
            <p className="text-sm font-semibold text-foreground">Delivery log</p>
            <p className="rounded-[var(--radius-chip)] border border-border px-2 py-0.5 font-mono text-xs text-muted-foreground">
              Example data
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border font-mono text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-normal whitespace-nowrap">Time</th>
                  <th className="px-4 py-2.5 font-normal whitespace-nowrap">Type</th>
                  <th className="px-4 py-2.5 font-normal whitespace-nowrap">Recipient</th>
                  <th className="px-4 py-2.5 font-normal whitespace-nowrap">Channel</th>
                  <th className="px-4 py-2.5 font-normal whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ROWS.map((row, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-muted-foreground">
                      {row.time}
                    </td>
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-foreground">{row.type}</td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-muted-foreground">
                      {row.user}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{row.channel}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusChip status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}
