import { useEffect, useState, type FormEvent } from 'react'
import { usePreferences, useSetPreferences } from '@/hooks/use-preferences'
import { getErrorMessage } from '@/lib/error-message'
import type { ChannelType, NotificationFrequency, PreferenceEntry } from '@/lib/api-types'
import { Button, Input, PageHeader, Select, SkeletonRows, Table, TableBody, TableHead, TableRow, Td, Th } from '@/components/ui'

const CHANNELS: ChannelType[] = ['email', 'inapp', 'push', 'sms']
const FREQUENCIES: NotificationFrequency[] = ['INSTANT', 'DIGEST']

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
      <PageHeader title="Preferences" description="Look up a user and set which channels they receive each notification type on." />
      <p className="mb-6 text-sm text-muted-foreground">
        Look up a user's channel opt-outs by their <code>userId</code>.
      </p>

      <form onSubmit={handleLoad} className="mb-6 flex gap-2">
        <Input
          value={userIdInput}
          onChange={(e) => setUserIdInput(e.target.value)}
          placeholder="userId, e.g. usr_123abc"
          className="w-64"
        />
        <Button type="submit" disabled={!userIdInput.trim()}>
          Load
        </Button>
      </form>

      {activeUserId && (
        <>
          {preferencesQuery.isLoading && <SkeletonRows rows={3} />}
          {preferencesQuery.isError && (
            <p className="text-sm text-state-failed">{getErrorMessage(preferencesQuery.error)}</p>
          )}

          {preferencesQuery.isSuccess && (
            <div>
              <p className="mb-4 text-sm text-muted-foreground">
                Rules for <strong className="text-foreground">{activeUserId}</strong>. A{' '}
                <code>notificationType</code> of <code>*</code> applies to every type unless a more
                specific rule exists. Anything not listed here defaults to enabled and instant.
                Setting a rule's frequency to <strong>Digest</strong> batches that channel's
                notifications into a periodic summary instead of sending each one immediately.
              </p>

              {rows.length === 0 && (
                <p className="mb-4 text-sm text-muted-foreground">No rules yet — add one below.</p>
              )}

              {rows.length > 0 && (
                <div className="mb-4">
                  <Table>
                    <TableHead>
                      <tr>
                        <Th>Notification type</Th>
                        <Th>Channel</Th>
                        <Th>Enabled</Th>
                        <Th>Frequency</Th>
                        <Th />
                      </tr>
                    </TableHead>
                    <TableBody>
                      {rows.map((row, index) => (
                        <TableRow key={index}>
                          <Td>
                            <Input
                              value={row.notificationType}
                              onChange={(e) => updateRow(index, { notificationType: e.target.value })}
                              placeholder="* or order.shipped"
                            />
                          </Td>
                          <Td>
                            <Select
                              value={row.channel}
                              onChange={(e) => updateRow(index, { channel: e.target.value as ChannelType })}
                            >
                              {CHANNELS.map((channel) => (
                                <option key={channel} value={channel}>
                                  {channel}
                                </option>
                              ))}
                            </Select>
                          </Td>
                          <Td>
                            <input
                              type="checkbox"
                              checked={row.enabled}
                              onChange={(e) => updateRow(index, { enabled: e.target.checked })}
                              className="h-4 w-4 accent-accent"
                            />
                          </Td>
                          <Td>
                            <Select
                              value={row.frequency ?? 'INSTANT'}
                              onChange={(e) =>
                                updateRow(index, { frequency: e.target.value as NotificationFrequency })
                              }
                            >
                              {FREQUENCIES.map((frequency) => (
                                <option key={frequency} value={frequency}>
                                  {frequency === 'INSTANT' ? 'Instant' : 'Digest'}
                                </option>
                              ))}
                            </Select>
                          </Td>
                          <Td className="text-right">
                            <button
                              type="button"
                              onClick={() => removeRow(index)}
                              className="text-sm text-state-failed hover:underline"
                            >
                              Remove
                            </button>
                          </Td>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              <div className="flex items-center gap-3">
                <Button type="button" variant="secondary" onClick={addRow}>
                  Add rule
                </Button>
                <Button type="button" onClick={handleSave} disabled={setPreferences.isPending}>
                  {setPreferences.isPending ? 'Saving…' : 'Save changes'}
                </Button>
                {setPreferences.isSuccess && (
                  <span className="text-sm text-state-delivered">Saved.</span>
                )}
              </div>
              {setPreferences.isError && (
                <p className="mt-2 text-sm text-state-failed">{getErrorMessage(setPreferences.error)}</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
