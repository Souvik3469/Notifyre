import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNotifications } from '@/hooks/use-notifications'
import { getErrorMessage } from '@/lib/error-message'

const STATUS_STYLES: Record<string, string> = {
  delivered: 'bg-green-100 text-green-700',
  queued: 'bg-gray-100 text-gray-600',
  sending: 'bg-blue-100 text-blue-700',
  failed: 'bg-red-100 text-red-700',
  partially_delivered: 'bg-yellow-100 text-yellow-700',
}

export function NotificationsPage() {
  const [userId, setUserId] = useState('')
  const { data, isLoading, isError, error } = useNotifications(userId ? { userId } : {})

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Notifications</h1>
        <input
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="Filter by userId…"
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      {isLoading && <p className="text-sm text-gray-500">Loading…</p>}
      {isError && <p className="text-sm text-red-600">{getErrorMessage(error)}</p>}
      {data && data.data.length === 0 && <p className="text-sm text-gray-500">No notifications yet.</p>}

      {data && data.data.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2 font-medium">User</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Channels</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.data.map((notification) => (
                <tr key={notification.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2">
                    <Link
                      to={`/notifications/${notification.id}`}
                      className="text-indigo-600 hover:underline"
                    >
                      {notification.userId}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-gray-700">{notification.type}</td>
                  <td className="px-4 py-2 text-gray-500">{notification.channels.join(', ')}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        STATUS_STYLES[notification.status] ?? 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {notification.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-gray-500">
                    {new Date(notification.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
