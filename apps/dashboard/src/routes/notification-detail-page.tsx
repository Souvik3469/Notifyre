import { useParams, Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useNotification } from '@/hooks/use-notifications'
import { getErrorMessage } from '@/lib/error-message'
import { Table, TableBody, TableHead, TableRow, Td, Th } from '@/components/ui'

export function NotificationDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, isLoading, isError, error } = useNotification(id)

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>
  if (isError) return <p className="text-sm text-state-failed">{getErrorMessage(error)}</p>
  if (!data) return null

  const failedEntries = data.deliveryTimeline.filter((entry) => entry.errorMessage)

  return (
    <div>
      <Link
        to="/notifications"
        className="mb-4 inline-flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to notifications
      </Link>
      <h1 className="mb-1 text-lg font-semibold text-foreground">{data.type}</h1>
      <div className="mb-6">
        <p className="text-sm text-muted-foreground">
          {data.userId} · {new Date(data.createdAt).toLocaleString()} · status: {data.status}
        </p>
        {data.scheduledAt && (
          <p className="text-sm text-accent">
            Scheduled for {new Date(data.scheduledAt).toLocaleString()}
          </p>
        )}
      </div>

      <h2 className="mb-2 text-sm font-semibold text-foreground">Delivery timeline</h2>
      <Table>
        <TableHead>
          <tr>
            <Th>Channel</Th>
            <Th>Status</Th>
            <Th>Provider</Th>
            <Th>Attempt</Th>
            <Th>Duration</Th>
            <Th>Time</Th>
          </tr>
        </TableHead>
        <TableBody>
          {data.deliveryTimeline.map((entry, index) => (
            <TableRow key={index}>
              <Td>{entry.channel}</Td>
              <Td>{entry.status}</Td>
              <Td className="text-muted-foreground">{entry.provider ?? '—'}</Td>
              <Td className="text-muted-foreground">{entry.attempt}</Td>
              <Td className="text-muted-foreground">{entry.durationMs != null ? `${entry.durationMs}ms` : '—'}</Td>
              <Td className="text-muted-foreground">{new Date(entry.timestamp).toLocaleTimeString()}</Td>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {failedEntries.length > 0 && (
        <div className="mt-4 space-y-2">
          {failedEntries.map((entry, index) => (
            <p
              key={index}
              className="rounded-[var(--radius-control)] border border-state-failed/35 px-3 py-2 text-sm text-state-failed"
            >
              {entry.channel}: {entry.errorMessage}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
