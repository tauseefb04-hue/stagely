import { hostname } from "node:os";
import { eq } from "drizzle-orm";
import { env } from "@/env";
import { refundStaging } from "@/lib/credits";
import { closeDb, db } from "@/lib/db";
import { staging } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { logger } from "@/lib/logger";
import { createProviders } from "@/staging/providers";
import { processJob } from "./process";
import { claimNextJob, heartbeat, recoverStaleJobs, releaseJobs } from "./queue";

// Next.js loads .env itself; the worker runs outside Next, so load it here (no-op in containers).
try {
  process.loadEnvFile(".env");
} catch {}

const workerId = `${hostname()}-${process.pid}-${newId("w", 6)}`;
const log = logger.child({ service: "worker", workerId });
const inFlight = new Map<string, Promise<void>>();
let stopping = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function lane(n: number) {
  const e = env();
  while (!stopping) {
    let job;
    try {
      job = await claimNextJob(workerId);
    } catch (err) {
      log.error("worker.claim_failed", { lane: n, err });
      await sleep(e.WORKER_POLL_MS * 2);
      continue;
    }
    if (!job) {
      await sleep(e.WORKER_POLL_MS);
      continue;
    }
    const beat = setInterval(() => heartbeat(job.id, workerId).catch(() => {}), 30_000);
    const p = processJob(job, workerId, log).finally(() => {
      clearInterval(beat);
      inFlight.delete(job.id);
    });
    inFlight.set(job.id, p);
    await p;
  }
}

async function janitor() {
  while (!stopping) {
    try {
      const { requeued, exhausted } = await recoverStaleJobs();
      if (requeued) log.warn("worker.requeued_stale", { count: requeued });
      for (const id of exhausted) {
        await db
          .update(staging)
          .set({ status: "failed", error: "Processing was interrupted repeatedly. Your credit was refunded.", lockedAt: null, lockedBy: null, finishedAt: new Date() })
          .where(eq(staging.id, id));
        await refundStaging(id, "Refund: processing interrupted");
        log.error("worker.job_exhausted", { stagingId: id });
      }
    } catch (err) {
      log.error("worker.janitor_failed", { err });
    }
    for (let i = 0; i < 60 && !stopping; i++) await sleep(1000);
  }
}

async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info("worker.stopping", { signal, inFlight: inFlight.size });
  const timeout = sleep(90_000).then(() => "timeout" as const);
  const result = await Promise.race([Promise.allSettled(inFlight.values()).then(() => "done" as const), timeout]);
  if (result === "timeout") {
    log.warn("worker.shutdown_timeout", { releasing: [...inFlight.keys()] });
    await releaseJobs(workerId, [...inFlight.keys()]).catch((err) => log.error("worker.release_failed", { err }));
  }
  await closeDb();
  log.info("worker.stopped");
  process.exit(0);
}

async function main() {
  const e = env();
  const { imageEditor, vision } = createProviders(); // fail fast on bad config
  log.info("worker.start", { concurrency: e.WORKER_CONCURRENCY, imageProvider: imageEditor.name, visionProvider: vision.name });
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  await Promise.all([janitor(), ...Array.from({ length: e.WORKER_CONCURRENCY }, (_, i) => lane(i))]);
}

main().catch((err) => {
  log.error("worker.crashed", { err });
  process.exit(1);
});
