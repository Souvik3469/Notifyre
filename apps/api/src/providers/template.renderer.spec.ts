import { renderTemplate } from './template.renderer';

describe('renderTemplate', () => {
  it('substitutes known variables', () => {
    expect(
      renderTemplate('Hi {{firstName}}, order {{orderNumber}} shipped', {
        firstName: 'Ada',
        orderNumber: '#456',
      }),
    ).toBe('Hi Ada, order #456 shipped');
  });

  it('replaces unknown variables with an empty string', () => {
    expect(renderTemplate('Hi {{firstName}}', {})).toBe('Hi ');
  });

  it('treats null/undefined values as an empty string', () => {
    expect(renderTemplate('Hi {{firstName}}', { firstName: null })).toBe('Hi ');
    expect(renderTemplate('Hi {{firstName}}', { firstName: undefined })).toBe(
      'Hi ',
    );
  });

  it('HTML-escapes substituted values — data is attacker-controlled, the template string is not', () => {
    const result = renderTemplate('<p>Hi {{firstName}}</p>', {
      firstName: '<script>alert(1)</script>',
    });
    expect(result).toBe('<p>Hi &lt;script&gt;alert(1)&lt;/script&gt;</p>');
    expect(result).not.toContain('<script>');
  });

  it('escapes all HTML-significant characters', () => {
    expect(renderTemplate('{{v}}', { v: `&<>"'` })).toBe(
      '&amp;&lt;&gt;&quot;&#39;',
    );
  });

  it('does not escape the surrounding template markup itself', () => {
    const result = renderTemplate('<p class="greeting">Hi {{name}}</p>', {
      name: 'Ada',
    });
    expect(result).toBe('<p class="greeting">Hi Ada</p>');
  });

  it('coerces non-string values to strings before escaping', () => {
    expect(renderTemplate('Count: {{count}}', { count: 42 })).toBe('Count: 42');
  });
});
