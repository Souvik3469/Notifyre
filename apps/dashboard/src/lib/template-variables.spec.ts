import { extractVariables, renderVariables, renderHtmlPreview } from './template-variables'

describe('extractVariables', () => {
  it('returns an empty array when no text contains a variable', () => {
    expect(extractVariables('plain text', undefined, '')).toEqual([])
  })

  it('extracts a single variable', () => {
    expect(extractVariables('Hi {{firstName}}')).toEqual(['firstName'])
  })

  it('dedupes the same variable appearing in multiple texts', () => {
    expect(extractVariables('Hi {{firstName}}', 'Bye {{firstName}}')).toEqual(['firstName'])
  })

  it('returns variables sorted alphabetically, not in appearance order', () => {
    expect(extractVariables('{{zebra}} and {{apple}}')).toEqual(['apple', 'zebra'])
  })

  it('tolerates extra whitespace inside the braces', () => {
    expect(extractVariables('{{  spaced  }}')).toEqual(['spaced'])
  })

  it('supports dotted variable names', () => {
    expect(extractVariables('{{user.name}}')).toEqual(['user.name'])
  })

  it('ignores undefined and empty-string inputs mixed with real text', () => {
    expect(extractVariables(undefined, '', '{{orderNumber}}')).toEqual(['orderNumber'])
  })
})

describe('renderVariables', () => {
  it('substitutes a known variable with its value', () => {
    expect(renderVariables('Hi {{firstName}}', { firstName: 'Ada' })).toBe('Hi Ada')
  })

  it('leaves the placeholder in place when no value was supplied', () => {
    expect(renderVariables('Hi {{firstName}}', {})).toBe('Hi {{firstName}}')
  })

  it('leaves the placeholder in place when the supplied value is an empty string', () => {
    expect(renderVariables('Hi {{firstName}}', { firstName: '' })).toBe('Hi {{firstName}}')
  })

  it('returns an empty string for undefined input text', () => {
    expect(renderVariables(undefined, { firstName: 'Ada' })).toBe('')
  })

  it('does not escape HTML in the substituted value (plain-text preview only)', () => {
    expect(renderVariables('{{name}}', { name: '<b>Ada</b>' })).toBe('<b>Ada</b>')
  })
})

describe('renderHtmlPreview', () => {
  it('substitutes a known variable and HTML-escapes the value, leaving surrounding markup intact', () => {
    expect(renderHtmlPreview('<p>Hi {{name}}</p>', { name: 'Ada' })).toBe('<p>Hi Ada</p>')
  })

  it('HTML-escapes a value containing markup, mirroring template.renderer.ts server-side', () => {
    expect(renderHtmlPreview('<p>{{name}}</p>', { name: '<script>alert(1)</script>' })).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    )
  })

  it('escapes quotes and ampersands in the substituted value', () => {
    expect(renderHtmlPreview('{{value}}', { value: `Tom & "Jerry"'s` })).toBe(
      'Tom &amp; &quot;Jerry&quot;&#39;s',
    )
  })

  it('leaves the placeholder in place when no value was supplied', () => {
    expect(renderHtmlPreview('<p>{{name}}</p>', {})).toBe('<p>{{name}}</p>')
  })

  it('returns an empty string for undefined input html', () => {
    expect(renderHtmlPreview(undefined, { name: 'Ada' })).toBe('')
  })
})
