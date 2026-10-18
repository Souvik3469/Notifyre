import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useAnalyticsOverview, useAnalyticsTimeseries } from '@/hooks/use-analytics'
import { getErrorMessage } from '@/lib/error-message'
import { Card, PageHeader, Skeleton } from '@/components/ui'
import type { ChannelTotals } from '@/lib/api-types'

/** Channel colours are semantic: the same hue identifies a channel everywhere. */
const CHANNEL_COLOURS: Record<string, string> = {
  email: 'var(--channel-email)',
  inapp: 'var(--channel-inapp)',
  'in-app': 'var(--channel-inapp)',
  digest: 'var(--channel-digest)',
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
    </Card>
  )
}

function ChannelRow({ name, totals }: { name: string; totals: ChannelTotals }) {
  // A channel with no traffic has no rate to report — guard the division rather
  // than rendering NaN at an operator.
  const rate = totals.sent > 0 ? `${((totals.delivered / totals.sent) * 100).toFixed(1)}%` : '—'

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border px-5 py-4 last:border-b-0">
      <span className="flex min-w-32 items-center gap-2.5 font-medium text-foreground">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: CHANNEL_COLOURS[name] ?? 'var(--muted-foreground)' }}
          aria-hidden
        />
        {name}
      </span>
      <span className="font-mono text-xs text-muted-foreground">sent {totals.sent}</span>
      <span className="font-mono text-xs text-state-delivered">delivered {totals.delivered}</span>
      <span className="font-mono text-xs text-state-failed">failed {totals.failed}</span>
      <span className="ml-auto font-mono text-xs text-muted-foreground">{rate}</span>
    </div>
  )
}

export function AnalyticsPage() {
  const overview = useAnalyticsOverview()
  const timeseries = useAnalyticsTimeseries('day')
  const byChannel = Object.entries(overview.data?.byChannel ?? {})

  return (
    <div>
      <PageHeader
        title="Analytics"
        description="Delivery volume and outcomes for this project, broken down by channel."
      />

      {overview.isError && (
        <p className="text-sm text-state-failed">{getErrorMessage(overview.error)}</p>
      )}

      {overview.data && (
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Sent" value={overview.data.totals.sent} />
          <StatCard label="Delivered" value={overview.data.totals.delivered} />
          <StatCard label="Failed" value={overview.data.totals.failed} />
          <StatCard
            label="Delivery rate"
            value={`${(overview.data.totals.deliveryRate * 100).toFixed(1)}%`}
          />
        </div>
      )}

      {overview.data && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold text-foreground">By channel</h2>
          <Card>
            {byChannel.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">
                No channel activity yet. Send your first notification and it will show up here.
              </p>
            ) : (
              byChannel.map(([name, totals]) => (
                <ChannelRow key={name} name={name} totals={totals} />
              ))
            )}
          </Card>
        </section>
      )}

      <h2 className="mb-3 text-sm font-semibold text-foreground">Delivery over time</h2>
      {timeseries.isLoading && <Skeleton className="h-64" />}
      {timeseries.data && timeseries.data.series.length === 0 && (
        <p className="text-sm text-muted-foreground">No data in this period yet.</p>
      )}
      {timeseries.data && timeseries.data.series.length > 0 && (
        <Card className="h-64 p-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeseries.data.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={(value: string) => new Date(value).toLocaleDateString()}
                tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
                stroke="var(--color-border)"
              />
              <YAxis
                tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
                stroke="var(--color-border)"
                allowDecimals={false}
              />
              <Tooltip
                labelFormatter={(value: string) => new Date(value).toLocaleString()}
                contentStyle={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-control)',
                  fontSize: 12,
                  color: 'var(--color-foreground)',
                }}
              />
              <Area
                type="monotone"
                dataKey="delivered"
                stackId="1"
                stroke="var(--color-state-delivered)"
                fill="var(--color-state-delivered)"
                fillOpacity={0.15}
              />
              <Area
                type="monotone"
                dataKey="failed"
                stackId="1"
                stroke="var(--color-state-failed)"
                fill="var(--color-state-failed)"
                fillOpacity={0.15}
              />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      )}
    </div>
  )
}
