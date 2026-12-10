import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';

export const PWNED_PASSWORDS_RANGE_URL =
  'https://api.pwnedpasswords.com/range/';
const PWNED_PASSWORDS_TIMEOUT_MS = 2000;
const HASH_PREFIX_LENGTH = 5;

/**
 * Checks a password against HaveIBeenPwned's breached-password corpus with the k-anonymity
 * range API (security-audit.md #14). Only the first 5 hex characters of the password's SHA-1
 * leave this process; the API returns every suffix sharing that prefix and the match happens
 * here. `Add-Padding` asks the API to pad the response with zero-count decoys so its size
 * says nothing about the prefix either.
 *
 * Fails open: if the API is slow, down or returns garbage, signup goes ahead and a warning is
 * logged. A third-party outage must not stop people creating accounts, and the check is a
 * strengthening of the length rule, not the only defence.
 */
@Injectable()
export class PwnedPasswordService {
  private readonly logger = new Logger(PwnedPasswordService.name);

  async isPwned(password: string): Promise<boolean> {
    const hash = createHash('sha1')
      .update(password)
      .digest('hex')
      .toUpperCase();
    const prefix = hash.slice(0, HASH_PREFIX_LENGTH);
    const suffix = hash.slice(HASH_PREFIX_LENGTH);

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      PWNED_PASSWORDS_TIMEOUT_MS,
    );
    try {
      const res = await fetch(`${PWNED_PASSWORDS_RANGE_URL}${prefix}`, {
        headers: { 'Add-Padding': 'true' },
        signal: controller.signal,
      });
      if (!res.ok) {
        this.logger.warn(
          `Breached-password check skipped: HaveIBeenPwned returned HTTP ${res.status}`,
        );
        return false;
      }
      return this.suffixIsListed(await res.text(), suffix);
    } catch (err) {
      // Never log the error message wholesale: keep it to what failed, nothing derived from
      // the password.
      const reason = controller.signal.aborted
        ? `timed out after ${PWNED_PASSWORDS_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.name
          : 'unknown error';
      this.logger.warn(`Breached-password check skipped: ${reason}`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // Each line is "SUFFIX:COUNT". Padding lines carry a count of 0 and are not real breaches.
  private suffixIsListed(body: string, suffix: string): boolean {
    return body.split('\n').some((line) => {
      const [lineSuffix, count] = line.trim().split(':');
      return lineSuffix === suffix && Number(count) > 0;
    });
  }
}
