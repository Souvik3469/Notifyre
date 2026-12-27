import { assertSecretsAreReal, findSecretProblems } from './secret-strength';

const REAL = 'a'.repeat(64);
const PLACEHOLDER = 'change_me_32_chars_minimum';

function env(overrides: Record<string, unknown> = {}) {
  return {
    NODE_ENV: 'production',
    JWT_SECRET: REAL,
    API_KEY_SECRET: REAL,
    SESSION_SECRET: REAL,
    ...overrides,
  };
}

describe('findSecretProblems', () => {
  it('accepts real high-entropy secrets', () => {
    expect(findSecretProblems(env())).toEqual([]);
  });

  it('flags the exact placeholder published in .env.example', () => {
    expect(findSecretProblems(env({ JWT_SECRET: PLACEHOLDER }))).toEqual([
      { name: 'JWT_SECRET', reason: 'placeholder' },
    ]);
  });

  it('flags the placeholder even with surrounding whitespace', () => {
    // .env parsers vary on trailing spaces; a padded placeholder is still public.
    expect(
      findSecretProblems(env({ SESSION_SECRET: `  ${PLACEHOLDER} ` })),
    ).toEqual([{ name: 'SESSION_SECRET', reason: 'placeholder' }]);
  });

  it('flags secrets shorter than 32 characters', () => {
    expect(findSecretProblems(env({ API_KEY_SECRET: 'short' }))).toEqual([
      { name: 'API_KEY_SECRET', reason: 'too-short' },
    ]);
  });

  it('reports every offending variable, not just the first', () => {
    const problems = findSecretProblems(
      env({ JWT_SECRET: PLACEHOLDER, API_KEY_SECRET: PLACEHOLDER }),
    );
    expect(problems.map((p) => p.name)).toEqual([
      'JWT_SECRET',
      'API_KEY_SECRET',
    ]);
  });
});

describe('assertSecretsAreReal', () => {
  it('throws in production when a placeholder is present', () => {
    expect(() =>
      assertSecretsAreReal(env({ JWT_SECRET: PLACEHOLDER })),
    ).toThrow(/Refusing to start/);
  });

  it('names the offending variable and how to fix it', () => {
    expect(() =>
      assertSecretsAreReal(env({ JWT_SECRET: PLACEHOLDER })),
    ).toThrow(/JWT_SECRET[\s\S]*openssl rand -hex 32/);
  });

  it('does not throw in production when every secret is real', () => {
    expect(() => assertSecretsAreReal(env())).not.toThrow();
  });

  it('warns but still boots outside production, so a fresh clone runs', () => {
    const log = { warn: jest.fn() };
    expect(() =>
      assertSecretsAreReal(
        env({ NODE_ENV: 'development', JWT_SECRET: PLACEHOLDER }),
        log,
      ),
    ).not.toThrow();
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('JWT_SECRET'),
    );
  });

  it('stays silent outside production when the secrets are real', () => {
    const log = { warn: jest.fn() };
    assertSecretsAreReal(env({ NODE_ENV: 'development' }), log);
    expect(log.warn).not.toHaveBeenCalled();
  });
});
