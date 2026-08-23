import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNotifications } from '@/hooks/use-notifications'
import { getErrorMessage } from '@/lib/error-message'
import { Badge, Input, Table, TableBody, TableHead, TableRow, Td, Th, type BadgeVariant } from '@/components/ui'

const STATUS_VARIANTS: Record<string, BadgeVariant> = {
  delivered: 'success',
  queued: 'neutral',
  sending: 'info',
  failed: 'danger',
  partially_delivered: 'warning',
}

export function NotificationsPage() {
  const [userId, setUserId] = useState('')
  const { data, isLoading, isError, error } = useNotifications(userId ? { userId } : {})

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Notifications</h1>
        <Input
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="Filter by userId…"
          className="w-64"
        />
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {isError && <p className="text-sm text-red-600">{getErrorMessage(error)}</p>}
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
                  <Link to={`/notifications/${notification.id}`} className="text-accent hover:underline">
                    {notification.userId}
                  </Link>
                </Td>
                <Td>{notification.type}</Td>
                <Td className="text-muted-foreground">{notification.channels.join(', ')}</Td>
                <Td>
                  <Badge variant={STATUS_VARIANTS[notification.status] ?? 'neutral'}>
                    {notification.status}
                  </Badge>
                </Td>
                <Td className="text-muted-foreground">{new Date(notification.createdAt).toLocaleString()}</Td>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
