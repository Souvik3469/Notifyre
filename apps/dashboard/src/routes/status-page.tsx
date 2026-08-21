import { useStatus } from '@/hooks/use-status'
import { getErrorMessage } from '@/lib/error-message'
import type { StatusCheck } from '@/lib/api-types'

const CHECK_LABELS: Record<'database' | 'redis', string> = {
  database: 'Database',
  redis: 'Queue & cache (Redis)',
}

function CheckRow({ name, check }: { name: 'database' | 'redis'; check: StatusCheck }) {
  return (
    <div className="flex items-center justify-between border-b border-gray-100 py-3 last:border-b-0">
      <span className="text-sm text-gray-700">{CHECK_LABELS[name]}</span>
      <div className="flex items-center gap-2">
        {check.latencyMs != null && (
          <span className="text-xs text-gray-400">{check.latencyMs}ms</span>
        )}
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            check.status === 'up' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
          }`}
        >
          {check.status === 'up' ? 'Operational' : 'Down'}
        </span>
      </div>
    </div>
  )
}

export function StatusPage() {
  const { data, isLoading, isError, error } = useStatus()

  return (
    <div className="flex min-h-screen items-start justify-center bg-gray-50 pt-24">
      <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-gray-900">Notifyre Status</h1>
        <p className="mb-6 text-sm text-gray-500">Live system status, refreshed every 10s.</p>

        {isLoading && <p className="text-sm text-gray-500">Checking…</p>}
        {isError && <p className="text-sm text-red-600">{getErrorMessage(error)}</p>}

        {data && (
          <>
            <div
              className={`mb-6 rounded-md px-4 py-3 text-sm font-medium ${
                data.status === 'operational'
                  ? 'bg-green-50 text-green-800'
                  : 'bg-red-50 text-red-800'
              }`}
            >
              {data.status === 'operational'
                ? 'All systems operational'
                : 'Degraded performance — one or more systems are down'}
            </div>

            <div className="mb-4">
              <CheckRow name="database" check={data.checks.database} />
              <CheckRow name="redis" check={data.checks.redis} />
            </div>

            <p className="text-xs text-gray-400">
              Last checked {new Date(data.timestamp).toLocaleTimeString()}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
