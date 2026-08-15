import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useAnalyticsOverview, useAnalyticsTimeseries } from '@/hooks/use-analytics'
import { getErrorMessage } from '@/lib/error-message'

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
    </div>
  )
}

export function AnalyticsPage() {
  const overview = useAnalyticsOverview()
  const timeseries = useAnalyticsTimeseries('day')

  return (
    <div>
      <h1 className="mb-6 text-lg font-semibold text-gray-900">Analytics</h1>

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

      <h2 className="mb-2 text-sm font-semibold text-gray-700">Delivery over time</h2>
      {timeseries.isLoading && <p className="text-sm text-gray-500">Loading…</p>}
      {timeseries.data && timeseries.data.series.length === 0 && (
        <p className="text-sm text-gray-500">No data in this period yet.</p>
      )}
      {timeseries.data && timeseries.data.series.length > 0 && (
        <div className="h-64 rounded-lg border border-gray-200 bg-white p-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeseries.data.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={(value: string) => new Date(value).toLocaleDateString()}
                tick={{ fontSize: 12 }}
              />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip labelFormatter={(value: string) => new Date(value).toLocaleString()} />
              <Area type="monotone" dataKey="delivered" stackId="1" stroke="#4f46e5" fill="#c7d2fe" />
              <Area type="monotone" dataKey="failed" stackId="1" stroke="#dc2626" fill="#fecaca" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
