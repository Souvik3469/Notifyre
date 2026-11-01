import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNotifications } from '@/hooks/use-notifications'
import { getErrorMessage } from '@/lib/error-message'
import { Input, StatusChip, Table, TableBody, TableHead, TableRow, Td, Th } from '@/components/ui'


export function NotificationsPage() {
  const [userId, setUserId] = useState('')
  const { data, isLoading, isError, error } = useNotifications(userId ? { userId } : {})

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">Notifications</h1>
        <Input
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="Filter by userId…"
          className="w-64"
        />
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {isError && <p className="text-sm text-state-failed">{getErrorMessage(error)}</p>}
      {data && data.data.length === 0 && <p className="text-sm text-muted-foreground">No notifications yet.</p>}

      {data && data.data.length > 0 && (
        <Table>
          <TableHead>
            <tr>
              <Th>User</Th>
              <Th>Type</Th>
              <Th>Channels</Th>
              <Th>Status</Th>
              <Th>Sent</Th>
            </tr>
          </TableHead>
          <TableBody>
            {data.data.map((notification) => (
              <TableRow key={notification.id}>
                <Td>
                  <Link to={`/notifications/${notification.id}`} className="font-mono text-xs text-accent hover:underline">
                    {notification.userId}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{notification.type}</Td>
                <Td className="whitespace-nowrap text-muted-foreground">{notification.channels.join(', ')}</Td>
                <Td>
                  <StatusChip status={notification.status} />
                </Td>
                <Td className="font-mono text-xs whitespace-nowrap text-muted-foreground">{new Date(notification.createdAt).toLocaleString()}</Td>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
