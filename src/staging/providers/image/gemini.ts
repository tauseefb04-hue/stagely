import { closestAspectRatio } from "@/lib/images";
import { fetchWithRetry, NoImageError, ProviderError } from "../http";
import type { ImageEditor, ImageEditRequest } from "./types";

const GEMINI_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  thought?: boolean;
}
interface GeminiResponse {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string; finishMessage?: string }[];
  promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
}

/**
 * Google Gemini native image editing ("Nano Banana" family) via the
 * generateContent REST endpoint. Default model: gemini-3.1-flash-image.
 */
export class GeminiImageEditor implements ImageEditor {
  readonly name = "gemini";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly imageSize: "1K" | "2K" | "4K",
  ) {}

  async edit(req: ImageEditRequest): Promise<Buffer> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = {
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: "image/jpeg", data: req.image.toString("base64") } }, { text: req.prompt }],
        },
      ],
      generationConfig: {
        responseModalities: ["IMAGE"],
        imageConfig: {
          aspectRatio: closestAspectRatio(req.width, req.height, GEMINI_RATIOS),
          imageSize: this.imageSize,
        },
      },
    };
    const res = await fetchWithRetry(this.name, url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as GeminiResponse;

    if (json.promptFeedback?.blockReason) {
      throw new NoImageError(this.name, `prompt blocked (${json.promptFeedback.blockReason})`);
    }
    const candidate = json.candidates?.[0];
    if (!candidate) throw new ProviderError("Gemini returned no candidates", this.name);
    const imagePart = candidate.content?.parts?.find((p) => p.inlineData?.data && !p.thought);
    if (!imagePart?.inlineData?.data) {
      const text = candidate.content?.parts?.map((p) => p.text).filter(Boolean).join(" ");
      throw new NoImageError(this.name, candidate.finishReason ?? text ?? "empty response");
    }
    return Buffer.from(imagePart.inlineData.data, "base64");
  }
}
