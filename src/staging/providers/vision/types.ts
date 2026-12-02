import type { QcReview, RoomAnalysis } from "../../types";

export interface VisionImage {
  jpeg: Buffer;
}

export interface VisionModel {
  readonly name: string;
  analyze(req: { image: VisionImage; system: string; prompt: string }): Promise<RoomAnalysis>;
  review(req: { original: VisionImage; edited: VisionImage; system: string; prompt: string }): Promise<QcReview>;
}
