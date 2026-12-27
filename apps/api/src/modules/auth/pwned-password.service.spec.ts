import { Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import {
  PwnedPasswordService,
  PWNED_PASSWORDS_RANGE_URL,
} from './pwned-password.service';

// security-audit.md #14. fetch is stubbed throughout: these tests make no network calls.
const PASSWORD = 'correct horse battery staple';
const SHA1 = createHash('sha1').update(PASSWORD).digest('hex').toUpperCase();
const PREFIX = SHA1.slice(0, 5);
const SUFFIX = SHA1.slice(5);

function rangeBody(...lines: string[]): string {
  return [
    '0018A45C4D1DEF81644B54AB7F969B88D65:3',
    ...lines,
    'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0',
  ].join('\r\n');
}

describe('PwnedPasswordService', () => {
  let service: PwnedPasswordService;
  let fetchMock: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    service = new PwnedPasswordService();
    fetchMock = jest.spyOn(global, 'fetch');
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    fetchMock.mockRestore();
    warn.mockRestore();
    jest.useRealTimers();
  });

  const respondWith = (body: string, status = 200) =>
    fetchMock.mockResolvedValue(new Response(body, { status }));

  it('sends only the first 5 characters of the SHA-1, never the password or full hash', async () => {
    respondWith(rangeBody());
    await service.isPwned(PASSWORD);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${PWNED_PASSWORDS_RANGE_URL}${PREFIX}`);
    expect(init.headers).toEqual({ 'Add-Padding': 'true' });
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const sent = JSON.stringify([url, init.headers, init.body ?? null]);
    expect(sent).not.toContain(SUFFIX);
    expect(sent).not.toContain(PASSWORD);
  });

  it('reports a password whose suffix is listed with a non-zero count', async () => {
    respondWith(rangeBody(`${SUFFIX}:42`));
    await expect(service.isPwned(PASSWORD)).resolves.toBe(true);
  });

  it('ignores a padding entry (count 0) for the same suffix', async () => {
    respondWith(rangeBody(`${SUFFIX}:0`));
    await expect(service.isPwned(PASSWORD)).resolves.toBe(false);
  });

  it('passes a password whose suffix is not listed', async () => {
    respondWith(rangeBody());
    await expect(service.isPwned(PASSWORD)).resolves.toBe(false);
  });

  it('fails open with a warning when the API returns an error status', async () => {
    respondWith('Service Unavailable', 503);

    await expect(service.isPwned(PASSWORD)).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'Breached-password check skipped: HaveIBeenPwned returned HTTP 503',
    );
  });

  it('fails open with a warning when the network call throws', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(service.isPwned(PASSWORD)).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'Breached-password check skipped: TypeError',
    );
  });

  it('aborts and fails open after 2 seconds when the API hangs', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );

    const result = service.isPwned(PASSWORD);
    await jest.advanceTimersByTimeAsync(1999);
    expect(warn).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'Breached-password check skipped: timed out after 2000ms',
    );
  });

  it('never logs the password or any part of its hash', async () => {
    fetchMock.mockRejectedValue(new Error(`boom ${PASSWORD} ${SHA1}`));
    await service.isPwned(PASSWORD);

    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toContain(PASSWORD);
    expect(logged).not.toContain(PREFIX);
  });
});
