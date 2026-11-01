import { useStatus } from '@/hooks/use-status'
import { getErrorMessage } from '@/lib/error-message'
import type { StatusCheck } from '@/lib/api-types'
import { Badge, Card } from '@/components/ui'

const CHECK_LABELS: Record<'database' | 'redis', string> = {
  database: 'Database',
  redis: 'Queue & cache (Redis)',
}

function CheckRow({ name, check }: { name: 'database' | 'redis'; check: StatusCheck }) {
  return (
    <div className="flex items-center justify-between border-b border-border py-3 last:border-b-0">
      <span className="text-sm text-foreground">{CHECK_LABELS[name]}</span>
      <div className="flex items-center gap-2">
        {check.latencyMs != null && (
          <span className="text-xs text-muted-foreground">{check.latencyMs}ms</span>
        )}
        <Badge variant={check.status === 'up' ? 'success' : 'danger'}>
          {check.status === 'up' ? 'Operational' : 'Down'}
        </Badge>
      </div>
    </div>
  )
}

export function StatusPage() {
  const { data, isLoading, isError, error } = useStatus()

  return (
    <div className="flex min-h-screen items-start justify-center bg-background pt-24">
      <Card className="w-full max-w-md p-8">
        <h1 className="mb-1 text-xl font-semibold text-foreground">Notifyre Status</h1>
        <p className="mb-6 text-sm text-muted-foreground">Live system status, refreshed every 10s.</p>

        {isLoading && <p className="text-sm text-muted-foreground">Checking…</p>}
        {isError && <p className="text-sm text-state-failed">{getErrorMessage(error)}</p>}

        {data && (
          <>
            <Badge variant={data.status === 'operational' ? 'success' : 'danger'} size="md" className="mb-6">
              {data.status === 'operational'
                ? 'All systems operational'
                : 'Degraded performance — one or more systems are down'}
            </Badge>

            <div className="mb-4">
              <CheckRow name="database" check={data.checks.database} />
              <CheckRow name="redis" check={data.checks.redis} />
            </div>

            <p className="text-xs text-muted-foreground">
              Last checked {new Date(data.timestamp).toLocaleTimeString()}
            </p>
          </>
        )}
      </Card>
    </div>
  )
}
