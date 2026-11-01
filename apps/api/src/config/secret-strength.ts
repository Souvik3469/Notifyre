/**
 * Rejects the documented placeholder secrets before they can reach a real
 * deployment (security-audit.md finding #1).
 *
 * `.env.example` is committed and publicly readable, so its literal values are
 * known to everyone. JWT_SECRET signs every widget token — anyone holding it can
 * mint a token for any userId in any projectId and read that user's live
 * notification stream. The previous boot validator only checked these vars were
 * non-empty strings, which the placeholders satisfy.
 */

/** Values published in `.env.example`, and therefore not secret from anybody. */
const PUBLISHED_PLACEHOLDERS = new Set(['change_me_32_chars_minimum']);

const MIN_SECRET_LENGTH = 32;

export const SECRET_VARS = [
  'JWT_SECRET',
  'API_KEY_SECRET',
  'SESSION_SECRET',
] as const;

export interface SecretProblem {
  name: string;
  reason: 'placeholder' | 'too-short';
}

export function findSecretProblems(
  config: Record<string, unknown>,
): SecretProblem[] {
  const problems: SecretProblem[] = [];

  for (const name of SECRET_VARS) {
    const value = config[name];
    if (typeof value !== 'string') continue;

    if (PUBLISHED_PLACEHOLDERS.has(value.trim())) {
      problems.push({ name, reason: 'placeholder' });
    } else if (value.length < MIN_SECRET_LENGTH) {
      problems.push({ name, reason: 'too-short' });
    }
  }

  return problems;
}

function describe(problems: SecretProblem[]): string {
  const lines = problems.map((p) =>
    p.reason === 'placeholder'
      ? `  - ${p.name} is still the placeholder published in .env.example`
      : `  - ${p.name} is shorter than ${MIN_SECRET_LENGTH} characters`,
  );
  return [
    ...lines,
    '',
    '  Generate real values with:  openssl rand -hex 32',
  ].join('\n');
}

/**
 * Hard-fails in production; warns loudly everywhere else.
 *
 * The asymmetry is deliberate. A placeholder on localhost is harmless and
 * refusing to boot there would mean a fresh clone cannot run `npm run dev`
 * without ceremony — for a public repo that is a real cost and buys no safety.
 * A placeholder in production is the exact mistake this exists to stop.
 */
export function assertSecretsAreReal(
  config: Record<string, unknown>,
  log: Pick<Console, 'warn'> = console,
): void {
  const problems = findSecretProblems(config);
  if (problems.length === 0) return;

  if (config.NODE_ENV === 'production') {
    throw new Error(
      `Refusing to start: insecure secrets in a production environment.\n${describe(problems)}`,
    );
  }

  log.warn(
    `[config] Insecure secrets detected (allowed outside production):\n${describe(problems)}`,
  );
}
