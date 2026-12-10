import { admitInSlidingWindow, SLIDING_WINDOW_ADMIT } from './sliding-window';

// The script's behaviour runs against real Redis in test/app.e2e-spec.ts; this pins down what
// the helper sends and how it reads the reply.
describe('admitInSlidingWindow', () => {
  afterEach(() => jest.useRealTimers());

  function call(redis: { eval: jest.Mock }) {
    return redis.eval.mock.calls[0] as [
      string,
      number,
      string,
      number,
      number,
      number,
      string,
      string,
    ];
  }

  it('sends one script with key, time, window, limit, a unique member and the reject flag', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(1) };

    await expect(
      admitInSlidingWindow(redis as never, 'ratelimit:x', 100, 60_000, {
        nowMs: 1_000,
      }),
    ).resolves.toBe(true);

    const [script, numKeys, key, now, windowMs, limit, member, flag] =
      call(redis);
    expect(script).toBe(SLIDING_WINDOW_ADMIT);
    expect(numKeys).toBe(1);
    expect(key).toBe('ratelimit:x');
    expect(now).toBe(1_000);
    expect(windowMs).toBe(60_000);
    expect(limit).toBe(100);
    expect(member).toMatch(/^1000:[0-9a-f]{16}$/);
    expect(flag).toBe('0');
  });

  it('passes the countRejected flag through', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(0) };
    await admitInSlidingWindow(redis as never, 'k', 10, 1, {
      countRejected: true,
    });
    expect(call(redis)[7]).toBe('1');
  });

  it('gives two requests in the same millisecond different members', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(1) };
    await admitInSlidingWindow(redis as never, 'k', 10, 1, { nowMs: 5 });
    await admitInSlidingWindow(redis as never, 'k', 10, 1, { nowMs: 5 });
    const members = redis.eval.mock.calls.map((c: unknown[]) => c[6]);
    expect(new Set(members).size).toBe(2);
  });

  it('uses the process clock when no time is given', async () => {
    jest.useFakeTimers({ now: 1_234_567 });
    const redis = { eval: jest.fn().mockResolvedValue(1) };
    await admitInSlidingWindow(redis as never, 'k', 10, 1);
    expect(call(redis)[3]).toBe(1_234_567);
  });

  it('reads 1 as admitted and 0 as refused, whatever type the reply has', async () => {
    const yes = { eval: jest.fn().mockResolvedValue('1') };
    const no = { eval: jest.fn().mockResolvedValue(0) };
    await expect(admitInSlidingWindow(yes as never, 'k', 1, 1)).resolves.toBe(
      true,
    );
    await expect(admitInSlidingWindow(no as never, 'k', 1, 1)).resolves.toBe(
      false,
    );
  });

  it('trims, counts, then adds and sets the TTL, in that order, inside the script', () => {
    const order = [
      'ZREMRANGEBYSCORE',
      'ZCARD',
      'ZADD',
      'ZREMRANGEBYRANK',
      'PEXPIRE',
    ].map((cmd) => SLIDING_WINDOW_ADMIT.indexOf(`'${cmd}'`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
