import type Redis from 'ioredis';

// INCR and PEXPIRE run inside one Lua script, so Redis executes them as a single
// indivisible step. The earlier limiters did `get` then `set` from Node: two requests
// could both read N and both write N + 1, so the counter lost updates and a burst of
// parallel requests got past the limit. That is a race between requests in one
// process (at the `await` between the two calls) and between API instances (which
// share nothing but Redis). INCR returns a distinct value to every caller, however
// many arrive at once.
//
// The TTL is refreshed on every increment. Callers whose key already contains the
// window (`...:{windowStart}`) get a fresh key each window, so the refresh only keeps
// the old key around a little longer. A caller with a window-free key (the
// auth-failure counter) gets a lockout that lasts while the attempts keep coming.
const INCREMENT_WITH_TTL = `
local count = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[1])
return count
`;

/** Atomically increments `key`, (re)sets its TTL, and returns the new count. */
export async function incrementWithTtl(
  redis: Redis,
  key: string,
  ttlMs: number,
): Promise<number> {
  const count = await redis.eval(INCREMENT_WITH_TTL, 1, key, ttlMs);
  return Number(count);
}
