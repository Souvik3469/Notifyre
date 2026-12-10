import { randomBytes } from 'crypto';
import type Redis from 'ioredis';

// Sliding-window log (security-audit.md #11). The key is a sorted set holding one member per
// admitted request, scored by its time in ms. Each call drops members older than the window,
// counts what is left, and admits the request only if that count is under the limit. A fixed
// window (INCR on a `...:{windowIndex}` key) let a burst straddling a boundary reach about 2x
// the limit; here any window-length span holds at most `limit` admitted requests.
//
// Every step runs in one Lua script, so Redis executes them as a single indivisible step:
// parallel requests (in one process or across instances) cannot both see `limit - 1` and both
// get in, which is the race the earlier INCR script closed and this keeps closed.
//
// By default a rejected request is not recorded, so the limit is exactly "at most N admitted in
// any window". With `countRejected` (the login lockout) a rejected attempt is recorded too, so an
// IP that keeps trying stays locked out, as the old INCR counter did; the set is then trimmed to
// its newest `limit` members so a flood cannot grow it. The TTL is reset on every write, so the
// key disappears one window after the last recorded request.
const SLIDING_WINDOW_ADMIT = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local countRejected = ARGV[5] == '1'
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local admitted = redis.call('ZCARD', KEYS[1]) < limit
if admitted or countRejected then
  redis.call('ZADD', KEYS[1], now, ARGV[4])
  if not admitted then
    redis.call('ZREMRANGEBYRANK', KEYS[1], 0, -(limit + 1))
  end
  redis.call('PEXPIRE', KEYS[1], window)
end
if admitted then
  return 1
end
return 0
`;

export interface SlidingWindowOptions {
  /** Record refused requests too, so sustained retrying keeps the key full. */
  countRejected?: boolean;
  /** Override the clock (ms since epoch). Only for tests. */
  nowMs?: number;
}

/**
 * Atomically admits one request into the sliding window at `key`, or refuses it.
 * Returns true if admitted (fewer than `limit` requests in the last `windowMs`).
 *
 * Time comes from this process's clock, not Redis's: with more than one API instance, clock skew
 * of s ms between them shifts a window edge by up to s ms, nothing worse.
 */
export async function admitInSlidingWindow(
  redis: Redis,
  key: string,
  limit: number,
  windowMs: number,
  options: SlidingWindowOptions = {},
): Promise<boolean> {
  const nowMs = options.nowMs ?? Date.now();
  // Two requests in the same millisecond need distinct members, or ZADD would merge them.
  const member = `${nowMs}:${randomBytes(8).toString('hex')}`;
  const admitted = await redis.eval(
    SLIDING_WINDOW_ADMIT,
    1,
    key,
    nowMs,
    windowMs,
    limit,
    member,
    options.countRejected ? '1' : '0',
  );
  return Number(admitted) === 1;
}

export { SLIDING_WINDOW_ADMIT };
