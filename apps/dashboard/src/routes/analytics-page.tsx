import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useAnalyticsOverview, useAnalyticsTimeseries } from '@/hooks/use-analytics'
import { getErrorMessage } from '@/lib/error-message'
import { Card } from '@/components/ui'

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-foreground">{value}</p>
    </Card>
  )
}

export function AnalyticsPage() {
  const overview = useAnalyticsOverview()
  const timeseries = useAnalyticsTimeseries('day')

  return (
    <div>
      <h1 className="mb-6 text-lg font-semibold text-foreground">Analytics</h1>

      {overview.isError && <p className="text-sm text-red-600">{getErrorMessage(overview.error)}</p>}

      {overview.data && (
        <div className="mb-8 grid grid-cols-4 gap-4">
          <StatCard label="Sent" value={overview.data.totals.sent} />
          <StatCard label="Delivered" value={overview.data.totals.delivered} />
          <StatCard label="Failed" value={overview.data.totals.failed} />
          <StatCard
            label="Delivery rate"
            value={`${(overview.data.totals.deliveryRate * 100).toFixed(1)}%`}
          />
        </div>
      )}

      <h2 className="mb-2 text-sm font-semibold text-foreground">Delivery over time</h2>
      {timeseries.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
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
              />
              <YAxis tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }} allowDecimals={false} />
              <Tooltip
                labelFormatter={(value: string) => new Date(value).toLocaleString()}
                contentStyle={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 6,
                  fontSize: 12,
                  color: 'var(--color-foreground)',
                }}
              />
              <Area
                type="monotone"
                dataKey="delivered"
                stackId="1"
                stroke="var(--color-accent)"
                fill="var(--color-accent)"
                fillOpacity={0.15}
              />
              <Area type="monotone" dataKey="failed" stackId="1" stroke="#ef4444" fill="#ef4444" fillOpacity={0.15} />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      )}
    </div>
  )
}
