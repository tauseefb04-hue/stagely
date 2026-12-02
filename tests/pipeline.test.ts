import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { NotStageableError, runStagingPipeline, type PipelineConfig, type ProgressPatch } from "@/staging/pipeline";
import { NoImageError } from "@/staging/providers/http";
import { MockImageEditor } from "@/staging/providers/image/mock";
import type { ImageEditor } from "@/staging/providers/image/types";
import { MockVision } from "@/staging/providers/vision/mock";
import type { RoomAnalysis } from "@/staging/types";
import { fakeRoomPhoto, MemoryStorage, quietLog } from "./helpers";

const config: PipelineConfig = { maxAttempts: 3, passScore: 75, disclosureText: "Virtually Staged", outputMaxEdge: 2560 };

async function setup(opts: { vision?: MockVision; editor?: ImageEditor; width?: number; height?: number } = {}) {
  const storage = new MemoryStorage();
  await storage.put("u/u1/photos/p1/original.jpg", await fakeRoomPhoto(opts.width ?? 1500, opts.height ?? 1000));
  const progress: ProgressPatch[] = [];
  return {
    storage,
    progress,
    deps: {
      storage,
      imageEditor: opts.editor ?? new MockImageEditor(0),
      vision: opts.vision ?? new MockVision({ delayMs: 0 }),
      config,
      log: quietLog,
      onProgress: async (p: ProgressPatch) => void progress.push(p),
    },
  };
}

const input = {
  stagingId: "stg_1",
  userId: "u1",
  mode: "stage" as const,
  style: "modern",
  roomType: null,
  notes: null,
  originalKey: "u/u1/photos/p1/original.jpg",
};

describe("runStagingPipeline", () => {
  it("stages, reviews, labels and stores all deliverables", async () => {
    const { storage, deps, progress } = await setup();
    const result = await runStagingPipeline(input, deps);

    expect(result.status).toBe("succeeded");
    expect(result.roomType).toBe("living_room");
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]).toMatchObject({ step: "stage", n: 1, passed: true });
    expect(result.emptyKey).toBeNull();
    for (const key of [result.resultKey, result.watermarkedKey, result.thumbKey, result.attempts[0]!.key]) {
      expect(storage.files.has(key)).toBe(true);
    }
    const meta = await sharp(await storage.get(result.resultKey)).metadata();
    expect([meta.width, meta.height]).toEqual([1500, 1000]);
    expect(progress.some((p) => p.analysis)).toBe(true);
    expect(progress.map((p) => p.progress).filter(Boolean)).toContain("Quality check");
  });

  it("retries with reviewer feedback when QC rejects the first attempt", async () => {
    const editor = new MockImageEditor(0);
    const { deps } = await setup({ editor, vision: new MockVision({ failFirst: true, delayMs: 0 }) });
    const result = await runStagingPipeline(input, deps);

    expect(result.status).toBe("succeeded");
    expect(result.attempts.map((a) => a.passed)).toEqual([false, true]);
    expect(editor.calls).toHaveLength(2);
    expect(editor.calls[0]!.prompt).not.toContain("previous attempt");
    expect(editor.calls[1]!.prompt).toContain("A window on the far wall was removed");
  });

  it("declutters furnished rooms first and delivers the empty room too", async () => {
    class FurnishedVision extends MockVision {
      override async analyze(): Promise<RoomAnalysis> {
        return { ...(await super.analyze()), occupancy: "furnished", itemsToRemove: ["old sofa"] };
      }
    }
    const editor = new MockImageEditor(0);
    const { storage, deps } = await setup({ editor, vision: new FurnishedVision({ delayMs: 0 }) });
    const result = await runStagingPipeline({ ...input, mode: "declutter_stage" }, deps);

    expect(result.attempts.map((a) => a.step)).toEqual(["declutter", "stage"]);
    expect(editor.calls[0]!.prompt).toMatch(/remove all furniture/i);
    expect(editor.calls[0]!.prompt).toContain("old sofa");
    expect(result.emptyKey).not.toBeNull();
    expect(storage.files.has(result.emptyKey!)).toBe(true);
  });

  it("skips the declutter step when the room is already empty", async () => {
    const editor = new MockImageEditor(0);
    const { deps } = await setup({ editor });
    const result = await runStagingPipeline({ ...input, mode: "declutter_stage" }, deps);
    expect(result.attempts.map((a) => a.step)).toEqual(["stage"]);
    expect(editor.calls).toHaveLength(1);
  });

  it("declutter_only returns the emptied room as the result", async () => {
    const { deps } = await setup();
    const result = await runStagingPipeline({ ...input, mode: "declutter_only" }, deps);
    expect(result.attempts.map((a) => a.step)).toEqual(["declutter"]);
    expect(result.emptyKey).toBeNull();
    expect(result.status).toBe("succeeded");
  });

  it("returns the best attempt as needs_review when nothing passes", async () => {
    class StrictVision extends MockVision {
      private n = 0;
      override async review() {
        this.n++;
        return {
          architecturePreserved: true,
          cameraPreserved: true,
          issues: [{ severity: "major" as const, category: "scale" as const, description: "Sofa too large" }],
          realism: 6,
          styleMatch: 6,
          score: [50, 70, 60][this.n - 1] ?? 40,
          summary: "meh",
        };
      }
    }
    const { deps } = await setup({ vision: new StrictVision({ delayMs: 0 }) });
    const result = await runStagingPipeline(input, deps);
    expect(result.status).toBe("needs_review");
    expect(result.attempts).toHaveLength(3);
    expect(result.qcScore).toBe(70);
  });

  it("treats a missing image as a failed attempt and keeps going", async () => {
    let calls = 0;
    const flaky: ImageEditor = {
      name: "flaky",
      async edit(req) {
        calls++;
        if (calls === 1) throw new NoImageError("flaky", "IMAGE_SAFETY");
        return new MockImageEditor(0).edit(req);
      },
    };
    const { deps } = await setup({ editor: flaky });
    const result = await runStagingPipeline(input, deps);
    expect(result.status).toBe("succeeded");
    expect(result.attempts.map((a) => [a.passed, a.score])).toEqual([
      [false, 0],
      [true, 88],
    ]);
  });

  it("refuses photos the analyst marks as not stageable", async () => {
    class NoRoomVision extends MockVision {
      override async analyze(): Promise<RoomAnalysis> {
        return { ...(await super.analyze()), stageable: false, notStageableReason: "This is a photo of a floor plan." };
      }
    }
    const { deps } = await setup({ vision: new NoRoomVision({ delayMs: 0 }) });
    await expect(runStagingPipeline(input, deps)).rejects.toThrow(NotStageableError);
    await expect(runStagingPipeline(input, deps)).rejects.toThrow("floor plan");
  });

  it("caps output size for very large photos", async () => {
    const { storage, deps } = await setup({ width: 3000, height: 2000 });
    const result = await runStagingPipeline(input, { ...deps, config: { ...config, outputMaxEdge: 1200 } });
    const meta = await sharp(await storage.get(result.resultKey)).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 800]);
  });
});
