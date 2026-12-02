import { describe, expect, it } from "vitest";
import { reviewPasses } from "@/staging/pipeline";
import { analysisPrompt, declutterPrompt, reviewPrompt, stagePrompt } from "@/staging/prompts";
import { getStyle } from "@/staging/styles";
import type { QcReview, RoomAnalysis } from "@/staging/types";

const analysis: RoomAnalysis = {
  roomType: "living_room",
  isInterior: true,
  occupancy: "furnished",
  stageable: true,
  notStageableReason: null,
  cameraView: "wide, from the doorway",
  lighting: "daylight from left windows",
  flooring: "wide-plank oak",
  walls: "white walls",
  preserve: ["bay window on the back wall", "brick fireplace on the left wall"],
  itemsToRemove: ["old brown recliner", "boxes by the door"],
  usableFloorArea: "center of the room",
  layoutPlan: "Sofa facing the fireplace.",
};

describe("prompts", () => {
  it("stage prompt carries the style, layout and every preserved element", () => {
    const p = stagePrompt({ analysis, roomType: "living_room", style: getStyle("scandinavian"), baseIsEmptied: true });
    expect(p).toContain("Scandinavian");
    expect(p).toContain("Sofa facing the fireplace.");
    expect(p).toContain("bay window on the back wall");
    expect(p).toContain("brick fireplace on the left wall");
    expect(p).toMatch(/Do not crop/);
    expect(p).not.toContain("previous attempt");
  });

  it("feeds back only major/critical QC issues", () => {
    const p = stagePrompt({
      analysis,
      roomType: "living_room",
      style: getStyle("modern"),
      baseIsEmptied: false,
      notes: "Add a reading nook",
      feedback: [
        { severity: "critical", category: "architecture", description: "Window on the back wall became a door" },
        { severity: "minor", category: "style", description: "Pillows slightly too bright" },
      ],
    });
    expect(p).toContain("Window on the back wall became a door");
    expect(p).not.toContain("Pillows slightly too bright");
    expect(p).toContain("AGENT REQUEST: Add a reading nook");
  });

  it("declutter prompt lists items to remove", () => {
    const p = declutterPrompt(analysis);
    expect(p).toContain("old brown recliner");
    expect(p).toMatch(/remove all furniture/i);
  });

  it("analysis prompt honours a requested room type", () => {
    expect(analysisPrompt({ style: getStyle("modern"), requestedRoomType: "primary_bedroom", mode: "stage" })).toContain(
      "primary bedroom",
    );
  });

  it("review prompt tells the reviewer when furniture replacement is expected", () => {
    const p = reviewPrompt({ step: "stage", roomType: "bedroom", style: getStyle("coastal"), preserve: [], furnitureReplaced: true });
    expect(p).toContain("intentionally removed or replaced");
  });
});

describe("reviewPasses", () => {
  const good: QcReview = {
    architecturePreserved: true,
    cameraPreserved: true,
    issues: [{ severity: "minor", category: "style", description: "x" }],
    realism: 8,
    styleMatch: 8,
    score: 86,
    summary: "ok",
  };
  it("passes a clean high-scoring review", () => expect(reviewPasses(good, 75)).toBe(true));
  it("fails on a critical issue even with a high score", () =>
    expect(reviewPasses({ ...good, issues: [{ severity: "critical", category: "architecture", description: "x" }] }, 75)).toBe(false));
  it("fails when architecture changed", () => expect(reviewPasses({ ...good, architecturePreserved: false }, 75)).toBe(false));
  it("fails below the threshold", () => expect(reviewPasses({ ...good, score: 70 }, 75)).toBe(false));
});
