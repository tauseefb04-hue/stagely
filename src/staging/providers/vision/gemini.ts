import type { z } from "zod";
import {
  qcReviewJsonSchema,
  qcReviewSchema,
  roomAnalysisJsonSchema,
  roomAnalysisSchema,
  type QcReview,
  type RoomAnalysis,
} from "../../types";
import { extractJson, fetchWithRetry, ProviderError } from "../http";
import type { VisionImage, VisionModel } from "./types";

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Gemini as the vision model — lets you run the whole app on a single Google API key. */
export class GeminiVision implements VisionModel {
  readonly name = "gemini-vision";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  analyze(req: { image: VisionImage; system: string; prompt: string }): Promise<RoomAnalysis> {
    return this.call(req.system, [img(req.image), { text: withSchema(req.prompt, roomAnalysisJsonSchema) }], roomAnalysisSchema);
  }

  review(req: { original: VisionImage; edited: VisionImage; system: string; prompt: string }): Promise<QcReview> {
    return this.call(
      req.system,
      [
        { text: "Image 1 — ORIGINAL:" },
        img(req.original),
        { text: "Image 2 — EDITED:" },
        img(req.edited),
        { text: withSchema(req.prompt, qcReviewJsonSchema) },
      ],
      qcReviewSchema,
    );
  }

  private async call<T>(system: string, parts: Part[], validator: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const res = await fetchWithRetry(
      this.name,
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      },
      { timeoutMs: 120_000 },
    );
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    let data: unknown;
    try {
      data = extractJson(text);
    } catch (err) {
      throw new ProviderError(`Gemini returned non-JSON output: ${(err as Error).message}`, this.name);
    }
    const parsed = validator.safeParse(data);
    if (!parsed.success) throw new ProviderError(`Gemini returned invalid JSON: ${parsed.error.message.slice(0, 300)}`, this.name);
    return parsed.data;
  }
}

function img(i: VisionImage): Part {
  return { inlineData: { mimeType: "image/jpeg", data: i.jpeg.toString("base64") } };
}

function withSchema(prompt: string, schema: object) {
  return `${prompt}\n\nRespond with a single JSON object matching this JSON Schema:\n${JSON.stringify(schema)}`;
}
