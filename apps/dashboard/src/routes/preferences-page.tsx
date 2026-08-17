import { useEffect, useState, type FormEvent } from 'react'
import { usePreferences, useSetPreferences } from '@/hooks/use-preferences'
import { getErrorMessage } from '@/lib/error-message'
import type { ChannelType, NotificationFrequency, PreferenceEntry } from '@/lib/api-types'

const CHANNELS: ChannelType[] = ['email', 'inapp', 'push', 'sms']
const FREQUENCIES: NotificationFrequency[] = ['INSTANT', 'DIGEST']

const inputClass =
  'rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

const buttonClass =
  'rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'

export function PreferencesPage() {
  const [userIdInput, setUserIdInput] = useState('')
  const [activeUserId, setActiveUserId] = useState<string | undefined>(undefined)
  const [rows, setRows] = useState<PreferenceEntry[]>([])

  const preferencesQuery = usePreferences(activeUserId)
  const setPreferences = useSetPreferences(activeUserId)

  useEffect(() => {
    if (preferencesQuery.data) setRows(preferencesQuery.data.preferences)
  }, [preferencesQuery.data])

  function handleLoad(event: FormEvent): void {
    event.preventDefault()
    setActiveUserId(userIdInput.trim())
  }

  function updateRow(index: number, patch: Partial<PreferenceEntry>): void {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function removeRow(index: number): void {
    setRows((prev) => prev.filter((_, i) => i !== index))
  }

  function addRow(): void {
    setRows((prev) => [
      ...prev,
      { notificationType: '', channel: 'email', enabled: false, frequency: 'INSTANT' },
    ])
  }

  function handleSave(): void {
    const validRows = rows.filter((row) => row.notificationType.trim().length > 0)
    setPreferences.mutate(validRows)
  }

  return (
    <div>
      <h1 className="mb-1 text-lg font-semibold text-gray-900">Preferences</h1>
      <p className="mb-6 text-sm text-gray-500">
        Look up a user's channel opt-outs by their <code>userId</code>.
      </p>

      <form onSubmit={handleLoad} className="mb-6 flex gap-2">
        <input
          value={userIdInput}
          onChange={(e) => setUserIdInput(e.target.value)}
          placeholder="userId, e.g. usr_123abc"
          className={`${inputClass} w-64`}
        />
        <button type="submit" disabled={!userIdInput.trim()} className={buttonClass}>
          Load
        </button>
      </form>

      {activeUserId && (
        <>
          {preferencesQuery.isLoading && <p className="text-sm text-gray-500">Loading…</p>}
          {preferencesQuery.isError && (
            <p className="text-sm text-red-600">{getErrorMessage(preferencesQuery.error)}</p>
          )}

          {preferencesQuery.isSuccess && (
            <div>
              <p className="mb-4 text-sm text-gray-500">
                Rules for <strong className="text-gray-700">{activeUserId}</strong>. A{' '}
                <code>notificationType</code> of <code>*</code> applies to every type unless a more
                specific rule exists. Anything not listed here defaults to enabled and instant.
                Setting a rule's frequency to <strong>Digest</strong> batches that channel's
                notifications into a periodic summary instead of sending each one immediately.
              </p>

              {rows.length === 0 && (
                <p className="mb-4 text-sm text-gray-500">No rules yet — add one below.</p>
              )}

              {rows.length > 0 && (
                <div className="mb-4 overflow-hidden rounded-lg border border-gray-200 bg-white">
                  <table className="w-full text-sm">
                    <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-4 py-2 font-medium">Notification type</th>
                        <th className="px-4 py-2 font-medium">Channel</th>
                        <th className="px-4 py-2 font-medium">Enabled</th>
                        <th className="px-4 py-2 font-medium">Frequency</th>
                        <th className="px-4 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((row, index) => (
                        <tr key={index}>
                          <td className="px-4 py-2">
                            <input
                              value={row.notificationType}
                              onChange={(e) => updateRow(index, { notificationType: e.target.value })}
                              placeholder="* or order.shipped"
                              className={`${inputClass} w-full`}
                            />
                          </td>
                          <td className="px-4 py-2">
                            <select
                              value={row.channel}
                              onChange={(e) =>
                                updateRow(index, { channel: e.target.value as ChannelType })
                              }
                              className={inputClass}
                            >
                              {CHANNELS.map((channel) => (
                                <option key={channel} value={channel}>
                                  {channel}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2">
                            <input
                              type="checkbox"
                              checked={row.enabled}
                              onChange={(e) => updateRow(index, { enabled: e.target.checked })}
                              className="h-4 w-4 accent-indigo-600"
                            />
                          </td>
                          <td className="px-4 py-2">
                            <select
                              value={row.frequency ?? 'INSTANT'}
                              onChange={(e) =>
                                updateRow(index, {
                                  frequency: e.target.value as NotificationFrequency,
                                })
                              }
                              className={inputClass}
                            >
                              {FREQUENCIES.map((frequency) => (
                                <option key={frequency} value={frequency}>
                                  {frequency === 'INSTANT' ? 'Instant' : 'Digest'}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeRow(index)}
                              className="text-sm text-red-600 hover:underline"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={addRow}
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Add rule
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={setPreferences.isPending}
                  className={buttonClass}
                >
                  {setPreferences.isPending ? 'Saving…' : 'Save changes'}
                </button>
                {setPreferences.isSuccess && <span className="text-sm text-green-600">Saved.</span>}
              </div>
              {setPreferences.isError && (
                <p className="mt-2 text-sm text-red-600">{getErrorMessage(setPreferences.error)}</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
