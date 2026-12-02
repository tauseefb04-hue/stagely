import { fitTo, imageSize, modelInput, outputSize, reviewInput, thumbnail } from "@/lib/images";
import type { StagingMode } from "@/lib/db/schema";
import type { Logger } from "@/lib/logger";
import { keys, type Storage } from "@/lib/storage";
import {
  ANALYST_SYSTEM,
  analysisPrompt,
  declutterPrompt,
  REVIEWER_SYSTEM,
  reviewPrompt,
  stagePrompt,
} from "./prompts";
import { NoImageError } from "./providers/http";
import type { ImageEditor, VisionModel } from "./providers";
import { getStyle, type RoomType } from "./styles";
import type { QcIssue, QcReview, RoomAnalysis, StagingAttempt } from "./types";
import { addDisclosureLabel } from "./watermark";

export interface PipelineInput {
  stagingId: string;
  userId: string;
  mode: StagingMode;
  style: string;
  roomType: RoomType | null;
  notes: string | null;
  originalKey: string;
}

export interface PipelineConfig {
  maxAttempts: number;
  passScore: number;
  disclosureText: string;
  outputMaxEdge: number;
}

export interface ProgressPatch {
  progress?: string;
  analysis?: RoomAnalysis;
  detectedRoomType?: string;
  attempts?: StagingAttempt[];
}

export interface PipelineDeps {
  storage: Pick<Storage, "get" | "put">;
  imageEditor: ImageEditor;
  vision: VisionModel;
  config: PipelineConfig;
  log: Logger;
  onProgress: (patch: ProgressPatch) => Promise<void>;
}

export interface PipelineResult {
  status: "succeeded" | "needs_review";
  roomType: RoomType;
  analysis: RoomAnalysis;
  attempts: StagingAttempt[];
  qcScore: number;
  resultKey: string;
  watermarkedKey: string;
  thumbKey: string;
  emptyKey: string | null;
}

/** The photo can't be staged (not a room, too dark, etc.). Message is shown to the agent. */
export class NotStageableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotStageableError";
  }
}

export function reviewPasses(review: QcReview, passScore: number) {
  return (
    review.architecturePreserved &&
    review.cameraPreserved &&
    !review.issues.some((i) => i.severity === "critical") &&
    review.score >= passScore
  );
}

/**
 * The virtual staging agent.
 *
 *   analyze ──► [declutter ⟲ QC] ──► stage ⟲ QC ──► label + thumbnails
 *
 * Every edit is reviewed by the vision model against the ORIGINAL photo; a
 * rejected edit is retried with the reviewer's issues fed back into the prompt.
 * If no attempt passes, the best-scoring one is returned as `needs_review`.
 */
export async function runStagingPipeline(input: PipelineInput, deps: PipelineDeps): Promise<PipelineResult> {
  const { storage, imageEditor, vision, config, log, onProgress } = deps;
  const style = getStyle(input.style);
  const attempts: StagingAttempt[] = [];

  // 1. Load and prepare the photo.
  const original = await storage.get(input.originalKey);
  const originalSize = await imageSize(original);
  const base = await modelInput(original);
  const reviewOriginal = { jpeg: await reviewInput(original) };

  // 2. Analyze the room and plan the layout.
  await onProgress({ progress: "Analyzing the room" });
  const analysis = await vision.analyze({
    image: reviewOriginal,
    system: ANALYST_SYSTEM,
    prompt: analysisPrompt({ style, requestedRoomType: input.roomType, mode: input.mode, notes: input.notes }),
  });
  const roomType: RoomType = input.roomType ?? analysis.roomType;
  await onProgress({ analysis, detectedRoomType: analysis.roomType });
  log.info("staging.analyzed", { roomType, occupancy: analysis.occupancy, stageable: analysis.stageable });

  if (!analysis.stageable) {
    throw new NotStageableError(analysis.notStageableReason || "This photo doesn't look like a room that can be staged.");
  }

  // Intermediate edits are kept at model-input size; only the final deliverable is resized.
  const out = { width: base.width, height: base.height };

  /** Runs one edit step with the QC/retry loop and returns the best attempt. */
  async function runStep(
    step: "declutter" | "stage",
    source: Buffer,
    buildPrompt: (feedback?: QcIssue[]) => string,
    furnitureReplaced: boolean,
  ) {
    const label = step === "declutter" ? "Clearing the room" : `Staging (${style.name})`;
    let feedback: QcIssue[] | undefined;
    let best: { image: Buffer; review: QcReview; passed: boolean } | undefined;

    for (let n = 1; n <= config.maxAttempts; n++) {
      const started = Date.now();
      await onProgress({ progress: n === 1 ? label : `${label} — retry ${n - 1} of ${config.maxAttempts - 1}` });

      let edited: Buffer;
      try {
        const raw = await imageEditor.edit({ image: source, prompt: buildPrompt(feedback), width: out.width, height: out.height });
        edited = await fitTo(raw, out.width, out.height);
      } catch (err) {
        if (!(err instanceof NoImageError)) throw err;
        log.warn("staging.no_image", { step, n, err });
        const issue: QcIssue = { severity: "critical", category: "other", description: `The image model returned no image (${err.message}).` };
        attempts.push({ step, n, key: "", passed: false, score: 0, summary: "No image returned", issues: [issue], durationMs: Date.now() - started, at: new Date().toISOString() });
        await onProgress({ attempts: [...attempts] });
        feedback = undefined;
        continue;
      }

      await onProgress({ progress: "Quality check" });
      const review = await vision.review({
        original: reviewOriginal,
        edited: { jpeg: await reviewInput(edited) },
        system: REVIEWER_SYSTEM,
        prompt: reviewPrompt({ step, roomType, style, preserve: analysis.preserve, furnitureReplaced }),
      });
      const passed = reviewPasses(review, config.passScore);
      const key = keys.stagingFile(input.userId, input.stagingId, `${step}-${n}.jpg`);
      await storage.put(key, edited, "image/jpeg");

      attempts.push({
        step,
        n,
        key,
        passed,
        score: Math.round(review.score),
        summary: review.summary,
        issues: review.issues,
        durationMs: Date.now() - started,
        at: new Date().toISOString(),
      });
      await onProgress({ attempts: [...attempts] });
      log.info("staging.attempt", { step, n, passed, score: review.score, issues: review.issues.length });

      if (!best || (passed && !best.passed) || (passed === best.passed && review.score > best.review.score)) {
        best = { image: edited, review, passed };
      }
      if (passed) break;
      feedback = review.issues;
    }

    if (!best) throw new Error(`The image model didn't return a usable image after ${config.maxAttempts} attempts.`);
    return best;
  }

  // 3. Optional declutter step.
  const hasFurniture = analysis.occupancy !== "empty";
  const declutter = input.mode === "declutter_only" || (input.mode === "declutter_stage" && hasFurniture);
  let stageSource = base.jpeg;
  let emptied: Awaited<ReturnType<typeof runStep>> | undefined;
  if (declutter) {
    emptied = await runStep("declutter", base.jpeg, (fb) => declutterPrompt(analysis, fb), false);
    stageSource = emptied.image;
  }

  // 4. Staging step.
  const final =
    input.mode === "declutter_only"
      ? emptied!
      : await runStep(
          "stage",
          stageSource,
          (fb) => stagePrompt({ analysis, roomType, style, notes: input.notes, baseIsEmptied: declutter, feedback: fb }),
          hasFurniture,
        );

  // 5. Deliverables: clean result, MLS-labeled result, thumbnail, optional empty room.
  await onProgress({ progress: "Finishing up" });
  const size = outputSize(originalSize.width, originalSize.height, config.outputMaxEdge);
  const clean = await fitTo(final.image, size.width, size.height);
  const labeled = await addDisclosureLabel(clean, config.disclosureText);
  const resultKey = keys.stagingFile(input.userId, input.stagingId, "staged.jpg");
  const watermarkedKey = keys.stagingFile(input.userId, input.stagingId, "staged-mls.jpg");
  const thumbKey = keys.stagingFile(input.userId, input.stagingId, "thumb.jpg");
  await storage.put(resultKey, clean, "image/jpeg");
  await storage.put(watermarkedKey, labeled, "image/jpeg");
  await storage.put(thumbKey, await thumbnail(clean), "image/jpeg");

  let emptyKey: string | null = null;
  if (emptied && input.mode !== "declutter_only") {
    emptyKey = keys.stagingFile(input.userId, input.stagingId, "empty.jpg");
    await storage.put(emptyKey, await fitTo(emptied.image, size.width, size.height), "image/jpeg");
  }

  const allPassed = final.passed && (!emptied || emptied.passed);
  return {
    status: allPassed ? "succeeded" : "needs_review",
    roomType,
    analysis,
    attempts,
    qcScore: Math.round(Math.min(final.review.score, emptied?.review.score ?? 100)),
    resultKey,
    watermarkedKey,
    thumbKey,
    emptyKey,
  };
}
