import { useParams, Link } from 'react-router-dom'
import { useNotification } from '@/hooks/use-notifications'
import { getErrorMessage } from '@/lib/error-message'

export function NotificationDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, isLoading, isError, error } = useNotification(id)

  if (isLoading) return <p className="text-sm text-gray-500">Loading…</p>
  if (isError) return <p className="text-sm text-red-600">{getErrorMessage(error)}</p>
  if (!data) return null

  const failedEntries = data.deliveryTimeline.filter((entry) => entry.errorMessage)

  return (
    <div>
      <Link to="/notifications" className="mb-4 inline-block text-sm text-indigo-600 hover:underline">
        ← Back to notifications
      </Link>
      <h1 className="mb-1 text-lg font-semibold text-gray-900">{data.type}</h1>
      <div className="mb-6">
        <p className="text-sm text-gray-500">
          {data.userId} · {new Date(data.createdAt).toLocaleString()} · status: {data.status}
        </p>
        {data.scheduledAt && (
          <p className="text-sm text-indigo-600">
            Scheduled for {new Date(data.scheduledAt).toLocaleString()}
          </p>
        )}
      </div>

      <h2 className="mb-2 text-sm font-semibold text-gray-700">Delivery timeline</h2>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-2 font-medium">Channel</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Provider</th>
              <th className="px-4 py-2 font-medium">Attempt</th>
              <th className="px-4 py-2 font-medium">Duration</th>
              <th className="px-4 py-2 font-medium">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.deliveryTimeline.map((entry, index) => (
              <tr key={index}>
                <td className="px-4 py-2 text-gray-700">{entry.channel}</td>
                <td className="px-4 py-2 text-gray-700">{entry.status}</td>
                <td className="px-4 py-2 text-gray-500">{entry.provider ?? '—'}</td>
                <td className="px-4 py-2 text-gray-500">{entry.attempt}</td>
                <td className="px-4 py-2 text-gray-500">
                  {entry.durationMs != null ? `${entry.durationMs}ms` : '—'}
                </td>
                <td className="px-4 py-2 text-gray-500">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {failedEntries.length > 0 && (
        <div className="mt-4 space-y-2">
          {failedEntries.map((entry, index) => (
            <p key={index} className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {entry.channel}: {entry.errorMessage}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
