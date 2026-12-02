import type { QcReview, RoomAnalysis } from "../../types";
import type { VisionModel } from "./types";

/**
 * Offline stand-in for the vision model. With `failFirst`, the first review of
 * each step fails so the retry loop can be exercised.
 */
export class MockVision implements VisionModel {
  readonly name = "mock-vision";
  private reviews = 0;

  constructor(private readonly opts: { failFirst?: boolean; delayMs?: number } = {}) {}

  async analyze(): Promise<RoomAnalysis> {
    await this.wait();
    return {
      roomType: "living_room",
      isInterior: true,
      occupancy: "empty",
      stageable: true,
      notStageableReason: null,
      cameraView: "wide-angle, chest height, from the entry looking toward the far wall",
      lighting: "soft natural daylight from the windows, warm-neutral",
      flooring: "light oak hardwood",
      walls: "warm white walls, flat white ceiling",
      preserve: ["two windows on the far wall", "doorway on the right wall", "baseboards", "ceiling light fixture"],
      itemsToRemove: [],
      usableFloorArea: "center and left of the room; keep the right doorway clear",
      layoutPlan: "Sofa centered facing the camera under the windows, rug in front, coffee table on the rug, plant in the left corner, floor lamp to the right of the sofa.",
    };
  }

  async review(): Promise<QcReview> {
    await this.wait();
    this.reviews++;
    if (this.opts.failFirst && this.reviews === 1) {
      return {
        architecturePreserved: false,
        cameraPreserved: true,
        issues: [{ severity: "critical", category: "architecture", description: "A window on the far wall was removed (mock failure)." }],
        realism: 6,
        styleMatch: 7,
        score: 35,
        summary: "Mock rejection to exercise the retry loop.",
      };
    }
    return {
      architecturePreserved: true,
      cameraPreserved: true,
      issues: [{ severity: "minor", category: "style", description: "Mock review: decor could be slightly warmer." }],
      realism: 8,
      styleMatch: 8,
      score: 88,
      summary: "Mock review: architecture intact, furniture well scaled.",
    };
  }

  private wait() {
    return new Promise((r) => setTimeout(r, this.opts.delayMs ?? 200));
  }
}
