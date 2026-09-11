import type { WorkerOptions } from 'bullmq';

/**
 * How long an idle worker blocks on Redis before re-polling, in seconds.
 *
 * BullMQ's default is 5s, which costs ~9 Redis commands per worker every 5 seconds — ~110
 * commands/minute/worker, ~9.5M/month for this app's two workers running 24/7. That is pure
 * idle cost: measured with zero HTTP traffic and an empty queue. It blew through Upstash's
 * 500k/month free tier in days (see decision-log.md's 2026-09-11 entry).
 *
 * Raising this does NOT delay job pickup. A worker blocks on the queue's marker key; enqueueing
 * a job writes that marker, which returns the blocking call immediately. This value only bounds
 * how long an *idle* worker waits before asking again when nothing arrived.
 */
const WORKER_IDLE_BLOCK_SECONDS = 120;

/**
 * How often each worker scans for jobs whose lock expired because the process died mid-job.
 *
 * BullMQ's default is 30s. Must stay comfortably above `lockDuration` (30s default) — this is
 * the worst-case delay before a job orphaned by a crash gets retried, which for this app is a
 * far cheaper trade than the per-minute Redis cost of scanning twice a minute forever.
 */
const WORKER_STALLED_CHECK_MS = 300_000;

/**
 * Shared by every @Processor in this app — both workers idle in the same always-on web service,
 * so they'd otherwise both pay BullMQ's default polling cost.
 */
export const WORKER_OPTIONS: Pick<
  WorkerOptions,
  'drainDelay' | 'stalledInterval'
> = {
  drainDelay: WORKER_IDLE_BLOCK_SECONDS,
  stalledInterval: WORKER_STALLED_CHECK_MS,
};
