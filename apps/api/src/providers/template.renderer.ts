const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

// String(value) on an object/array silently produces "[object Object]" — handle
// primitives explicitly and give objects a useful (if unusual) representation instead.
function toDisplayString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  return JSON.stringify(value) ?? '';
}

/**
 * Replaces {{variable}} placeholders in a template string with values from data.
 * Unknown variables are left as empty string. Substituted values are HTML-escaped —
 * `data` is attacker-controlled (the API caller), unlike the template string itself.
 */
export function renderTemplate(
  template: string,
  data: Record<string, unknown>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = data[key];
    if (value === undefined || value === null) return '';
    return escapeHtml(toDisplayString(value));
  });
}
