import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNotifications } from '@/hooks/use-notifications'
import { getErrorMessage } from '@/lib/error-message'
import { Button, EmptyState, Input, PageHeader, SkeletonRows, StatusChip, Table, TableBody, TableHead, TableRow, Td, Th } from '@/components/ui'


export function NotificationsPage() {
  const [userId, setUserId] = useState('')
  const { data, isLoading, isError, error } = useNotifications(userId ? { userId } : {})

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Every notification this project has sent, and what happened to it."
        action={
          <Input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="Filter by userId…"
            className="w-64"
          />
        }
      />

      {isLoading && <SkeletonRows rows={6} />}
      {isError && <p className="text-sm text-state-failed">{getErrorMessage(error)}</p>}
      {data && data.data.length === 0 && (
        userId ? (
          <EmptyState
            title={`No notifications for ${userId}`}
            description="This project has sent notifications, just none to that user. Check the id, or clear the filter to see everything."
            action={
              <Button variant="secondary" onClick={() => setUserId('')}>
                Clear filter
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No notifications yet"
            description="Send one from your backend with the SDK or the REST API and it will appear here within seconds."
          />
        )
      )}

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
