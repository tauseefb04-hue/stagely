import { and, eq } from "drizzle-orm";
import { env } from "@/env";
import { refundStaging } from "@/lib/credits";
import { db } from "@/lib/db";
import { photo, staging, type Staging } from "@/lib/db/schema";
import type { Logger } from "@/lib/logger";
import { storage } from "@/lib/storage";
import { NotStageableError, runStagingPipeline } from "@/staging/pipeline";
import { createProviders } from "@/staging/providers";
import { ProviderError } from "@/staging/providers/http";
import { isRoomType } from "@/staging/styles";

let providers: ReturnType<typeof createProviders> | undefined;

/** Runs one claimed job to completion and records the outcome. Never throws. */
export async function processJob(job: Staging, workerId: string, log: Logger): Promise<void> {
  const e = env();
  providers ??= createProviders();
  const jobLog = log.child({ stagingId: job.id, userId: job.userId });
  const owned = and(eq(staging.id, job.id), eq(staging.lockedBy, workerId));

  try {
    const [src] = await db.select().from(photo).where(eq(photo.id, job.photoId));
    if (!src) throw new NotStageableError("The original photo was deleted.");

    jobLog.info("staging.start", { mode: job.mode, style: job.style, run: job.runCount });
    const result = await runStagingPipeline(
      {
        stagingId: job.id,
        userId: job.userId,
        mode: job.mode,
        style: job.style,
        roomType: isRoomType(job.roomType) ? job.roomType : null,
        notes: job.notes,
        originalKey: src.originalKey,
      },
      {
        storage: storage(),
        imageEditor: providers.imageEditor,
        vision: providers.vision,
        log: jobLog,
        config: {
          maxAttempts: e.STAGING_MAX_ATTEMPTS,
          passScore: e.QC_PASS_SCORE,
          disclosureText: e.MLS_DISCLOSURE_TEXT,
          outputMaxEdge: e.OUTPUT_MAX_EDGE,
        },
        onProgress: async (patch) => {
          await db.update(staging).set({ ...patch, lockedAt: new Date() }).where(owned);
        },
      },
    );

    await db
      .update(staging)
      .set({
        status: result.status,
        progress: null,
        error: null,
        detectedRoomType: result.analysis.roomType,
        analysis: result.analysis,
        attempts: result.attempts,
        qcScore: result.qcScore,
        resultKey: result.resultKey,
        watermarkedKey: result.watermarkedKey,
        thumbKey: result.thumbKey,
        emptyKey: result.emptyKey,
        finishedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      })
      .where(owned);

    if (result.status === "needs_review" && e.REFUND_ON_NEEDS_REVIEW) {
      await refundStaging(job.id, "Refund: result didn't pass automatic quality check");
    }
    jobLog.info("staging.done", { status: result.status, score: result.qcScore, attempts: result.attempts.length });
  } catch (err) {
    const message = userFacingError(err);
    jobLog.error("staging.failed", { err, message });
    const updated = await db
      .update(staging)
      .set({ status: "failed", progress: null, error: message, finishedAt: new Date(), lockedAt: null, lockedBy: null })
      .where(owned)
      .returning({ id: staging.id })
      .catch((dbErr) => {
        jobLog.error("staging.fail_update_failed", { err: dbErr });
        return [];
      });
    // Only refund if we still owned the job (another worker may have reclaimed it).
    if (updated.length) {
      await refundStaging(job.id, "Refund: staging failed").catch((refundErr) =>
        jobLog.error("staging.refund_failed", { err: refundErr }),
      );
    }
  }
}

function userFacingError(err: unknown): string {
  if (err instanceof NotStageableError) return err.message;
  if (err instanceof ProviderError) {
    if (err.status === 429) return "The AI service is busy right now. Your credit was refunded — please try again in a few minutes.";
    if (err.status === 401 || err.status === 403) return "The AI service rejected our credentials. We've been notified; your credit was refunded.";
    return "The AI service had a problem processing this photo. Your credit was refunded — please try again.";
  }
  return "Something went wrong while staging this photo. Your credit was refunded.";
}
