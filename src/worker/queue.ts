import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { staging, type Staging } from "@/lib/db/schema";

/** A job whose lock hasn't been refreshed for this long is assumed orphaned (worker crashed). */
export const STALE_AFTER_SECONDS = 10 * 60;
/** Jobs that were picked up this many times without finishing are failed instead of retried. */
export const MAX_RUNS = 3;

/**
 * Claims the next queued job with FOR UPDATE SKIP LOCKED, so any number of
 * worker processes can poll the same table safely.
 *
 * Fairness: jobs from users with fewer jobs already processing go first, so
 * one agent uploading 60 photos doesn't starve everyone else.
 */
export async function claimNextJob(workerId: string): Promise<Staging | null> {
  const rows = await db.execute<{ id: string }>(sql`
    UPDATE ${staging}
    SET status = 'processing',
        locked_at = now(),
        locked_by = ${workerId},
        run_count = run_count + 1,
        started_at = coalesce(started_at, now()),
        progress = 'Starting',
        updated_at = now()
    WHERE id = (
      SELECT s.id FROM ${staging} s
      WHERE s.status = 'queued'
      ORDER BY (
        SELECT count(*) FROM ${staging} p
        WHERE p.user_id = s.user_id AND p.status = 'processing'
      ), s.created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const id = rows[0]?.id;
  if (!id) return null;
  const [job] = await db.select().from(staging).where(eq(staging.id, id));
  return job ?? null;
}

/** Keeps the lock fresh while a long job runs. */
export async function heartbeat(jobId: string, workerId: string) {
  await db
    .update(staging)
    .set({ lockedAt: new Date() })
    .where(and(eq(staging.id, jobId), eq(staging.lockedBy, workerId), eq(staging.status, "processing")));
}

/**
 * Requeues jobs orphaned by a crashed worker. Returns ids of jobs that have
 * exhausted MAX_RUNS so the caller can fail and refund them.
 */
export async function recoverStaleJobs(): Promise<{ requeued: number; exhausted: string[] }> {
  const requeued = await db.execute<{ id: string }>(sql`
    UPDATE ${staging}
    SET status = 'queued', locked_at = NULL, locked_by = NULL, progress = 'Queued (retrying after interruption)', updated_at = now()
    WHERE status = 'processing'
      AND locked_at < now() - make_interval(secs => ${STALE_AFTER_SECONDS})
      AND run_count < ${MAX_RUNS}
    RETURNING id
  `);
  const exhausted = await db.execute<{ id: string }>(sql`
    SELECT id FROM ${staging}
    WHERE status = 'processing'
      AND locked_at < now() - make_interval(secs => ${STALE_AFTER_SECONDS})
      AND run_count >= ${MAX_RUNS}
  `);
  return { requeued: requeued.length, exhausted: exhausted.map((r) => r.id) };
}

/** Puts this worker's in-flight jobs back in the queue (graceful shutdown). */
export async function releaseJobs(workerId: string, jobIds: string[]) {
  for (const id of jobIds) {
    await db
      .update(staging)
      .set({ status: "queued", lockedAt: null, lockedBy: null, progress: "Queued", runCount: sql`greatest(${staging.runCount} - 1, 0)` })
      .where(and(eq(staging.id, id), eq(staging.lockedBy, workerId), eq(staging.status, "processing")));
  }
}
