import { Link } from 'react-router-dom'
import { useTemplates } from '@/hooks/use-templates'
import { getErrorMessage } from '@/lib/error-message'

export function TemplatesPage() {
  const { data, isLoading, isError, error } = useTemplates()

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Templates</h1>
        <Link
          to="/templates/new"
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
        >
          New template
        </Link>
      </div>

      {isLoading && <p className="text-sm text-gray-500">Loading…</p>}
      {isError && <p className="text-sm text-red-600">{getErrorMessage(error)}</p>}
      {data && data.length === 0 && <p className="text-sm text-gray-500">No templates yet.</p>}

      {data && data.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.map((template) => (
                <tr key={template.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2">
                    <Link to={`/templates/${template.id}`} className="text-indigo-600 hover:underline">
                      {template.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-gray-700">{template.type}</td>
                  <td className="px-4 py-2 text-gray-500">
                    {new Date(template.updatedAt).toLocaleString()}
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
