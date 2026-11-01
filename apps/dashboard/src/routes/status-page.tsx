import { useStatus } from '@/hooks/use-status'
import { getErrorMessage } from '@/lib/error-message'
import type { StatusCheck } from '@/lib/api-types'
import { Badge, Card } from '@/components/ui'
import { BUILD_INFO } from '@/lib/build-info'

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

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  const hours = Math.floor(seconds / 3600)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

function BuildRow({ label, version, commit }: { label: string; version: string; commit: string }) {
  return (
    <div className="flex items-center justify-between">
      <span>{label}</span>
      <span className="font-mono">
        v{version}
        {commit !== 'unknown' && ` · ${commit}`}
      </span>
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

            <div className="space-y-1 border-t border-border pt-4 text-xs text-muted-foreground">
              <BuildRow label="Dashboard" version={BUILD_INFO.version} commit={BUILD_INFO.commit} />
              <BuildRow label="API" version={data.build.version} commit={data.build.commit} />
              <div className="flex items-center justify-between">
                <span>API uptime</span>
                <span className="font-mono">{formatUptime(data.build.uptimeSeconds)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Last checked</span>
                <span className="font-mono">{new Date(data.timestamp).toLocaleTimeString()}</span>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
