import { Link } from 'react-router-dom'
import { useTemplates } from '@/hooks/use-templates'
import { getErrorMessage } from '@/lib/error-message'
import { Table, TableBody, TableHead, TableRow, Td, Th, buttonVariants } from '@/components/ui'

export function TemplatesPage() {
  const { data, isLoading, isError, error } = useTemplates()

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Templates</h1>
        <Link to="/templates/new" className={buttonVariants()}>
          New template
        </Link>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {isError && <p className="text-sm text-state-failed">{getErrorMessage(error)}</p>}
      {data && data.length === 0 && <p className="text-sm text-muted-foreground">No templates yet.</p>}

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
