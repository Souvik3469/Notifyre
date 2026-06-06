/**
 * Replaces {{variable}} placeholders in a template string with values from data.
 * Unknown variables are left as empty string.
 */
export function renderTemplate(template: string, data: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = data[key]
    return value !== undefined && value !== null ? String(value) : ''
  })
}
