import { Logger } from '@nestjs/common';
import type { Worker } from 'bullmq';

/**
 * Bounds how fast a worker can retry when Redis keeps rejecting its commands.
 *
 * Why this exists — a real production incident (2026-09-16..18, see decision-log.md):
 * Upstash hit its monthly command quota and began replying `ERR max requests limit exceeded`
 * to every command. That is a `ReplyError`, NOT a connection error, and BullMQ's own
 * `retryIfFailed` only applies its `runRetryDelay` backoff to *connection* errors — a
 * ReplyError takes the `onlyEmitError` path, which returns immediately with no delay. The main
 * loop therefore re-issued the rejected command as fast as the network allowed: ~768/second
 * measured locally, ~900MB/hour of outbound traffic in production. That burned Render's entire
 * 5GB monthly bandwidth allowance and got the service suspended — one provider's quota taking
 * the app down via a second provider's billing, with zero user traffic involved.
 *
 * Tuning `drainDelay` (see worker-tuning.ts) does NOT help here: once the worker is erroring it
 * never reaches the blocking wait at all. The two problems are independent, which is why this
 * exists separately.
 *
 * The breaker turns "retry forever, as fast as possible" into "retry on an exponential backoff",
 * and — just as importantly — says so loudly in the logs, which is what was missing when this
 * actually happened.
 */

/** Errors inside {@link ERROR_WINDOW_MS} needed to trip the breaker. Healthy idle is ~0. */
const ERROR_BURST_THRESHOLD = 20;
const ERROR_WINDOW_MS = 10_000;

/** How long the worker stays paused on the first trip, doubling up to the cap on each retrip. */
const INITIAL_COOLDOWN_MS = 30_000;
const MAX_COOLDOWN_MS = 300_000;

/**
 * Quiet time after resuming before the backoff is considered recovered and reset to
 * {@link INITIAL_COOLDOWN_MS}. Without this, one bad minute would keep the cooldown maxed out
 * for the rest of the process's life.
 */
const RECOVERY_QUIET_MS = 60_000;

export class WorkerCircuitBreaker {
  private readonly logger: Logger;
  private errorTimestamps: number[] = [];
  private cooldownMs = INITIAL_COOLDOWN_MS;
  private isOpen = false;
  private resumeTimer?: NodeJS.Timeout;
  private recoveryTimer?: NodeJS.Timeout;

  constructor(private readonly queueName: string) {
    this.logger = new Logger(`WorkerCircuitBreaker:${queueName}`);
  }

  /** True while the worker is deliberately paused. Exposed for tests and for health reporting. */
  get open(): boolean {
    return this.isOpen;
  }

  /** Current backoff, in ms. Exposed for tests. */
  get cooldown(): number {
    return this.cooldownMs;
  }

  /**
   * Feed every BullMQ `'error'` event here. Trips the breaker once errors arrive faster than a
   * healthy worker ever would, pausing the worker rather than letting it spin.
   */
  recordError(error: Error, worker: Worker | undefined): void {
    // Already paused — errors can still trickle in from in-flight work. Don't re-trip on them,
    // or the cooldown would double on every straggler rather than once per real failure.
    if (this.isOpen) return;

    const now = Date.now();
    this.errorTimestamps.push(now);
    this.errorTimestamps = this.errorTimestamps.filter(
      (t) => now - t < ERROR_WINDOW_MS,
    );

    if (this.errorTimestamps.length < ERROR_BURST_THRESHOLD) return;
    this.trip(error, worker);
  }

  /** Cancels pending timers. Call from the owning worker's onModuleDestroy. */
  dispose(): void {
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.resumeTimer = undefined;
    this.recoveryTimer = undefined;
  }

  private trip(error: Error, worker: Worker | undefined): void {
    this.isOpen = true;
    this.errorTimestamps = [];
    if (this.recoveryTimer) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = undefined;
    }

    const cooldown = this.cooldownMs;
    this.logger.error(
      `Circuit breaker OPEN for queue "${this.queueName}": ` +
        `${ERROR_BURST_THRESHOLD}+ errors in ${ERROR_WINDOW_MS / 1000}s. ` +
        `Pausing this worker for ${cooldown / 1000}s to avoid a retry storm against Redis. ` +
        `Last error: ${error.message}`,
    );

    // pause(true) — don't wait for active jobs. Redis is the thing failing, so waiting on
    // in-flight work could block indefinitely. Worker.pause() is purely local state; it issues
    // no Redis commands, which is exactly what's needed when Redis is what's broken.
    void worker?.pause(true);

    this.resumeTimer = setTimeout(() => this.close(worker), cooldown);
    this.resumeTimer.unref();

    // Next trip waits longer. Capped, so a permanently-dead Redis settles into a slow poll
    // rather than either hammering it or giving up on recovery entirely.
    this.cooldownMs = Math.min(this.cooldownMs * 2, MAX_COOLDOWN_MS);
  }

  private close(worker: Worker | undefined): void {
    this.isOpen = false;
    this.errorTimestamps = [];
    this.resumeTimer = undefined;
    this.logger.log(
      `Circuit breaker CLOSED for queue "${this.queueName}" — resuming worker.`,
    );
    worker?.resume();

    this.recoveryTimer = setTimeout(() => {
      this.cooldownMs = INITIAL_COOLDOWN_MS;
      this.logger.log(
        `Queue "${this.queueName}" stable for ${RECOVERY_QUIET_MS / 1000}s — backoff reset.`,
      );
    }, RECOVERY_QUIET_MS);
    this.recoveryTimer.unref();
  }
}
