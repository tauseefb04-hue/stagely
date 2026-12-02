import type { z } from "zod";
import {
  qcReviewJsonSchema,
  qcReviewSchema,
  roomAnalysisJsonSchema,
  roomAnalysisSchema,
  type QcReview,
  type RoomAnalysis,
} from "../../types";
import { fetchWithRetry, ProviderError } from "../http";
import type { VisionImage, VisionModel } from "./types";

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: "image/jpeg"; data: string } };

interface MessagesResponse {
  content: ({ type: "tool_use"; name: string; input: unknown } | { type: "text"; text: string })[];
  stop_reason?: string;
}

/**
 * Claude as the staging agent's eyes: room analysis and quality review.
 * Structured output is obtained by forcing a single tool call whose
 * input_schema is the JSON shape we want, then validated with zod.
 */
export class AnthropicVision implements VisionModel {
  readonly name = "anthropic";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  analyze(req: { image: VisionImage; system: string; prompt: string }): Promise<RoomAnalysis> {
    return this.call(
      req.system,
      [image(req.image), { type: "text", text: req.prompt }],
      { name: "record_room_analysis", description: "Record the room analysis and staging plan.", schema: roomAnalysisJsonSchema },
      roomAnalysisSchema,
    );
  }

  review(req: { original: VisionImage; edited: VisionImage; system: string; prompt: string }): Promise<QcReview> {
    return this.call(
      req.system,
      [
        { type: "text", text: "Image 1 — ORIGINAL:" },
        image(req.original),
        { type: "text", text: "Image 2 — EDITED:" },
        image(req.edited),
        { type: "text", text: req.prompt },
      ],
      { name: "record_quality_review", description: "Record the quality-control verdict.", schema: qcReviewJsonSchema },
      qcReviewSchema,
    );
  }

  private async call<T>(
    system: string,
    content: ContentBlock[],
    tool: { name: string; description: string; schema: object },
    validator: z.ZodType<T, z.ZodTypeDef, unknown>,
  ): Promise<T> {
    const res = await fetchWithRetry(
      this.name,
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 4096,
          system,
          tools: [{ name: tool.name, description: tool.description, input_schema: tool.schema }],
          tool_choice: { type: "tool", name: tool.name },
          messages: [{ role: "user", content }],
        }),
      },
      { timeoutMs: 120_000 },
    );
    const json = (await res.json()) as MessagesResponse;
    const block = json.content.find((b) => b.type === "tool_use" && b.name === tool.name);
    if (!block || block.type !== "tool_use") {
      throw new ProviderError(`Claude did not return ${tool.name} (stop_reason=${json.stop_reason})`, this.name);
    }
    const parsed = validator.safeParse(block.input);
    if (!parsed.success) {
      throw new ProviderError(`Claude returned invalid ${tool.name}: ${parsed.error.message.slice(0, 300)}`, this.name);
    }
    return parsed.data;
  }
}

function image(img: VisionImage): ContentBlock {
  return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.jpeg.toString("base64") } };
}
