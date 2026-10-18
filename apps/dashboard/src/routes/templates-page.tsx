import { Link } from 'react-router-dom'
import { useTemplates } from '@/hooks/use-templates'
import { getErrorMessage } from '@/lib/error-message'
import { buttonVariants, EmptyState, PageHeader, SkeletonRows, Table, TableBody, TableHead, TableRow, Td, Th } from '@/components/ui'

export function TemplatesPage() {
  const { data, isLoading, isError, error } = useTemplates()

  return (
    <div>
      <PageHeader
        title="Templates"
        description="Reusable message bodies, with {{variable}} placeholders filled in at send time."
        action={
          data && data.length > 0 ? (
            <Link to="/templates/new" className={buttonVariants()}>
              New template
            </Link>
          ) : undefined
        }
      />

      {isLoading && <SkeletonRows rows={4} />}
      {isError && <p className="text-sm text-state-failed">{getErrorMessage(error)}</p>}
      {data && data.length === 0 && (
        <EmptyState
          title="No templates yet"
          description="A template holds the message body for one notification type, so your backend sends data instead of copy."
          action={
            <Link to="/templates/new" className={buttonVariants()}>
              New template
            </Link>
          }
        />
      )}

      {data && data.length > 0 && (
        <Table>
          <TableHead>
            <tr>
              <Th>Name</Th>
              <Th>Type</Th>
              <Th>Updated</Th>
            </tr>
          </TableHead>
          <TableBody>
            {data.map((template) => (
              <TableRow key={template.id}>
                <Td>
                  <Link to={`/templates/${template.id}`} className="text-accent hover:underline">
                    {template.name}
                  </Link>
                </Td>
                <Td>{template.type}</Td>
                <Td className="text-muted-foreground">{new Date(template.updatedAt).toLocaleString()}</Td>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
