// Test-only (excluded from the build): an in-memory stand-in for the Lua script in
// common/redis/sliding-window.ts. It takes the same eval arguments and applies the same rules,
// so guard specs can drive real admission decisions without a Redis server. Each eval call runs
// to completion synchronously, as Redis runs a script, so parallel callers are serialized the
// same way. The script itself runs against real Redis in test/app.e2e-spec.ts.
export interface FakeSlidingWindowRedis {
  sets: Map<string, number[]>;
  eval: jest.Mock;
  del: jest.Mock;
}

export function fakeSlidingWindowRedis(): FakeSlidingWindowRedis {
  const sets = new Map<string, number[]>();
  return {
    sets,
    eval: jest.fn(
      (
        _script: string,
        _numKeys: number,
        key: string,
        now: number,
        windowMs: number,
        limit: number,
        _member: string,
        countRejected: string,
      ) => {
        const live = (sets.get(key) ?? []).filter((t) => t > now - windowMs);
        const admitted = live.length < limit;
        if (admitted || countRejected === '1') {
          live.push(now);
          if (!admitted) live.splice(0, live.length - limit);
        }
        sets.set(key, live);
        return Promise.resolve(admitted ? 1 : 0);
      },
    ),
    del: jest.fn((...keys: string[]) => {
      keys.forEach((k) => sets.delete(k));
      return Promise.resolve(keys.length);
    }),
  };
}
