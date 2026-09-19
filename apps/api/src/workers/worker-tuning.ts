import type { WorkerOptions } from 'bullmq';

/**
 * How long an idle worker blocks on Redis before re-polling, in seconds.
 *
 * BullMQ's default is 5s, which costs ~8.7 Redis commands per poll cycle per worker. With this
 * app's two workers running 24/7 in one always-on service that measured **220 commands/minute at
 * complete idle** (~9.5M/month) — against Upstash's 500k/month free tier. It exhausted the quota
 * in under two days, which then triggered a production outage (see decision-log.md's 2026-09-20
 * entry and worker-circuit-breaker.ts).
 *
 * Raising this does NOT delay job pickup. A worker blocks on the queue's marker key; enqueueing
 * a job writes that marker, which returns the blocking call immediately — measured at 0.20-0.33s
 * end-to-end against a worker deliberately parked mid-block. This value only bounds how long an
 * *idle* worker waits before asking again when nothing arrived.
 */
const WORKER_IDLE_BLOCK_SECONDS = 300;

/**
 * How often each worker scans for jobs whose lock expired because the process died mid-job.
 *
 * BullMQ's default is 30s (~6.4 commands per scan per worker). Must stay comfortably above
 * `lockDuration` (30s default) — this is the worst-case delay before a job orphaned by a crash
 * gets retried, a far cheaper trade than scanning twice a minute forever.
 */
const WORKER_STALLED_CHECK_MS = 900_000;

/**
 * Shared by every @Processor in this app — both workers idle in the same always-on web service,
 * so they'd otherwise both pay BullMQ's default polling cost.
 *
 * Measured idle cost at these values (16-minute window, long enough to include a full stalled
 * scan): **3.9 commands/minute** across both workers, ~167k/month — about a third of the free
 * tier, leaving real headroom for actual traffic. (Defaults: 220/min.
 * An earlier attempt at 120s/5min measured 11.3/min ≈ 487k/month, which was ~97% of the quota
 * and far too close to the line given that exceeding it is what caused the outage.)
 */
export const WORKER_OPTIONS: Pick<
  WorkerOptions,
  'drainDelay' | 'stalledInterval'
> = {
  drainDelay: WORKER_IDLE_BLOCK_SECONDS,
  stalledInterval: WORKER_STALLED_CHECK_MS,
};
