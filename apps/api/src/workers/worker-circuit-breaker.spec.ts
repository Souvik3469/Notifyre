import type { Worker } from 'bullmq';
import { WorkerCircuitBreaker } from './worker-circuit-breaker';

// Mirrors the constants in worker-circuit-breaker.ts. Kept local on purpose: if someone changes
// a constant there, these tests should fail loudly rather than silently re-deriving the new value.
const THRESHOLD = 20;
const WINDOW_MS = 10_000;
const INITIAL_COOLDOWN_MS = 30_000;
const MAX_COOLDOWN_MS = 300_000;
const RECOVERY_QUIET_MS = 60_000;

describe('WorkerCircuitBreaker', () => {
  let worker: { pause: jest.Mock; resume: jest.Mock };
  let breaker: WorkerCircuitBreaker;

  const err = (msg = 'ERR max requests limit exceeded') => new Error(msg);
  const floodErrors = (count: number) => {
    for (let i = 0; i < count; i++) {
      breaker.recordError(err(), worker as unknown as Worker);
    }
  };

  beforeEach(() => {
    jest.useFakeTimers();
    worker = { pause: jest.fn(), resume: jest.fn() };
    breaker = new WorkerCircuitBreaker('notification');
  });

  afterEach(() => {
    breaker.dispose();
    jest.useRealTimers();
  });

  it('stays closed below the burst threshold', () => {
    floodErrors(THRESHOLD - 1);

    expect(breaker.open).toBe(false);
    expect(worker.pause).not.toHaveBeenCalled();
  });

  it('ignores errors that fall outside the sliding window', () => {
    floodErrors(THRESHOLD - 1);
    jest.advanceTimersByTime(WINDOW_MS + 1);
    floodErrors(THRESHOLD - 1);

    // Old errors aged out, so the second burst alone is still under the threshold.
    expect(breaker.open).toBe(false);
    expect(worker.pause).not.toHaveBeenCalled();
  });

  it('trips at the threshold and pauses the worker without waiting on active jobs', () => {
    floodErrors(THRESHOLD);

    expect(breaker.open).toBe(true);
    // pause(true) matters: Redis is the failing dependency, so waiting for in-flight jobs
    // to finish could block indefinitely.
    expect(worker.pause).toHaveBeenCalledWith(true);
  });

  it('does not re-trip (or re-escalate) on stragglers while already open', () => {
    floodErrors(THRESHOLD);
    expect(breaker.cooldown).toBe(INITIAL_COOLDOWN_MS * 2);

    floodErrors(THRESHOLD * 3);

    expect(worker.pause).toHaveBeenCalledTimes(1);
    expect(breaker.cooldown).toBe(INITIAL_COOLDOWN_MS * 2);
  });

  it('resumes the worker once the cooldown elapses', () => {
    floodErrors(THRESHOLD);
    expect(worker.resume).not.toHaveBeenCalled();

    jest.advanceTimersByTime(INITIAL_COOLDOWN_MS);

    expect(breaker.open).toBe(false);
    expect(worker.resume).toHaveBeenCalledTimes(1);
  });

  it('doubles the cooldown each time it re-trips after resuming', () => {
    floodErrors(THRESHOLD);
    jest.advanceTimersByTime(INITIAL_COOLDOWN_MS);

    floodErrors(THRESHOLD);
    expect(worker.pause).toHaveBeenCalledTimes(2);

    // Still failing, so the second pause lasts twice as long as the first.
    jest.advanceTimersByTime(INITIAL_COOLDOWN_MS);
    expect(breaker.open).toBe(true);
    jest.advanceTimersByTime(INITIAL_COOLDOWN_MS);
    expect(breaker.open).toBe(false);
  });

  it('caps the cooldown so a permanently dead Redis settles into a slow poll', () => {
    // Models a Redis that never recovers: every time the worker resumes, the errors come
    // straight back, so the breaker never gets a quiet period to reset its backoff.
    for (let i = 0; i < 10; i++) {
      const pausesFor = breaker.cooldown;
      floodErrors(THRESHOLD);
      jest.advanceTimersByTime(pausesFor);
    }

    expect(breaker.cooldown).toBe(MAX_COOLDOWN_MS);
  });

  it('resets the backoff after a quiet recovery period', () => {
    floodErrors(THRESHOLD);
    jest.advanceTimersByTime(INITIAL_COOLDOWN_MS);
    expect(breaker.cooldown).toBe(INITIAL_COOLDOWN_MS * 2);

    jest.advanceTimersByTime(RECOVERY_QUIET_MS);

    expect(breaker.cooldown).toBe(INITIAL_COOLDOWN_MS);
  });

  it('stops pending timers on dispose, so a resume never fires after shutdown', () => {
    floodErrors(THRESHOLD);
    breaker.dispose();

    jest.advanceTimersByTime(MAX_COOLDOWN_MS * 2);

    expect(worker.resume).not.toHaveBeenCalled();
  });

  it('tolerates a missing worker instance rather than throwing inside an error handler', () => {
    expect(() => {
      for (let i = 0; i < THRESHOLD; i++) breaker.recordError(err(), undefined);
    }).not.toThrow();
    expect(breaker.open).toBe(true);
  });
});
