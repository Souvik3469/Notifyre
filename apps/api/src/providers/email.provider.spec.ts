import { EmailProvider } from './email.provider';
import type { SendPayload } from './provider.interface';

const mockSend = jest.fn();
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: (...args: unknown[]) => mockSend(...args) },
  })),
}));

function makeConfig(values: Record<string, string>) {
  return { get: (key: string) => values[key] } as never;
}

function makePayload(overrides: Partial<SendPayload> = {}): SendPayload {
  return {
    notificationId: 'notif_1',
    projectId: 'proj_1',
    userId: 'usr_1',
    type: 'order.shipped',
    data: {},
    projectMode: 'live',
    ...overrides,
  } as SendPayload;
}

describe('EmailProvider', () => {
  let provider: EmailProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSend.mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    provider = new EmailProvider(
      makeConfig({ 'resend.apiKey': 're_test', 'resend.fromEmail': 'a@b.com' }),
    );
  });

  it('strips a <script> tag injected via a template variable before sending', async () => {
    await provider.send(
      makePayload({
        data: {
          email: 'user@example.com',
          firstName: '<script>alert(1)</script>',
        },
        template: {
          emailSubject: 'Hi',
          emailHtml: '<p>Hi {{firstName}}</p>',
        } as never,
      }),
    );

    const sentHtml = mockSend.mock.calls[0][0].html as string;
    expect(sentHtml).not.toContain('<script>');
    // the escaped, then-sanitized text content should still be present as plain text
    expect(sentHtml).toContain('Hi');
  });

  it('strips a <script> tag placed directly in the template HTML itself (not just via a variable)', async () => {
    await provider.send(
      makePayload({
        data: { email: 'user@example.com' },
        template: {
          emailSubject: 'Hi',
          emailHtml: '<p>Hello</p><script>alert(document.cookie)</script>',
        } as never,
      }),
    );

    const sentHtml = mockSend.mock.calls[0][0].html as string;
    expect(sentHtml).not.toContain('<script>');
    expect(sentHtml).toContain('<p>Hello</p>');
  });

  it('preserves ordinary allowed tags like <p> and <a href>', async () => {
    await provider.send(
      makePayload({
        data: { email: 'user@example.com' },
        template: {
          emailSubject: 'Hi',
          emailHtml:
            '<p>Track it <a href="https://example.com/track">here</a></p>',
        } as never,
      }),
    );

    const sentHtml = mockSend.mock.calls[0][0].html as string;
    expect(sentHtml).toContain('<a href="https://example.com/track">here</a>');
  });

  it('throws if there is no recipient email in data', async () => {
    await expect(
      provider.send(
        makePayload({
          data: {},
          template: { emailSubject: 'Hi', emailHtml: '<p>Hi</p>' } as never,
        }),
      ),
    ).rejects.toThrow('Email channel requires data.email field');
  });

  it('throws if subject/html cannot be resolved from either a template or inline data', async () => {
    await expect(
      provider.send(makePayload({ data: { email: 'user@example.com' } })),
    ).rejects.toThrow('Email requires subject and html content');
  });

  describe('test mode (security-audit.md #3)', () => {
    it('does not call Resend for a test-mode project', async () => {
      await provider.send(
        makePayload({
          projectMode: 'test',
          data: { email: 'victim@example.com' },
          template: { emailSubject: 'Hi', emailHtml: '<p>Hi</p>' } as never,
        }),
      );

      expect(mockSend).not.toHaveBeenCalled();
    });

    it('marks the result sandboxed so delivery logs stay honest', async () => {
      const result = await provider.send(
        makePayload({
          projectMode: 'test',
          data: { email: 'victim@example.com' },
          template: { emailSubject: 'Hi', emailHtml: '<p>Hi</p>' } as never,
        }),
      );

      expect(result.sandboxed).toBe(true);
      expect(result.messageId).toBe('test_notif_1');
    });

    it('still validates input, so test mode fails on what live would reject', async () => {
      // A suppressed send must not become a way to skip validation — otherwise
      // a payload that passes in test would surprise the caller in live.
      await expect(
        provider.send(
          makePayload({
            projectMode: 'test',
            data: {},
            template: { emailSubject: 'Hi', emailHtml: '<p>Hi</p>' } as never,
          }),
        ),
      ).rejects.toThrow(/data.email/);

      expect(mockSend).not.toHaveBeenCalled();
    });

    it('sends normally for a live project', async () => {
      const result = await provider.send(
        makePayload({
          projectMode: 'live',
          data: { email: 'real@example.com' },
          template: { emailSubject: 'Hi', emailHtml: '<p>Hi</p>' } as never,
        }),
      );

      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(result.sandboxed).toBeUndefined();
      expect(result.messageId).toBe('msg_1');
    });
  });
});
