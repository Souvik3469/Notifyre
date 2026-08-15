const VARIABLE_PATTERN = /\{\{\s*([\w.]+)\s*\}\}/g

export function extractVariables(...texts: (string | undefined)[]): string[] {
  const found = new Set<string>()
  for (const text of texts) {
    if (!text) continue
    for (const match of text.matchAll(VARIABLE_PATTERN)) {
      found.add(match[1])
    }
  }
  return Array.from(found).sort()
}

export function renderVariables(text: string | undefined, values: Record<string, string>): string {
  if (!text) return ''
  return text.replace(VARIABLE_PATTERN, (_match, name: string) => values[name] || `{{${name}}}`)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Mirrors apps/api/src/providers/template.renderer.ts: every substituted value is HTML-escaped,
// the surrounding markup is not. Also rendered inside a sandboxed iframe (no scripts) in the
// preview, as defense in depth.
export function renderHtmlPreview(html: string | undefined, values: Record<string, string>): string {
  if (!html) return ''
  return html.replace(
    VARIABLE_PATTERN,
    (_match, name: string) => escapeHtml(values[name] || `{{${name}}}`),
  )
}
