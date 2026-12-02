import { fetchWithRetry, NoImageError } from "../http";
import type { ImageEditor, ImageEditRequest } from "./types";

/**
 * OpenAI Image API edits endpoint. Default model: gpt-image-2.
 * Output is requested in the orientation closest to the source; the pipeline
 * then fits it back to the original aspect ratio.
 */
export class OpenAIImageEditor implements ImageEditor {
  readonly name = "openai";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly quality: "low" | "medium" | "high" | "auto",
  ) {}

  async edit(req: ImageEditRequest): Promise<Buffer> {
    const ratio = req.width / req.height;
    const size = ratio > 1.15 ? "1536x1024" : ratio < 0.87 ? "1024x1536" : "1024x1024";

    const form = new FormData();
    form.append("model", this.model);
    form.append("prompt", req.prompt);
    form.append("image", new Blob([new Uint8Array(req.image)], { type: "image/jpeg" }), "photo.jpg");
    form.append("size", size);
    form.append("quality", this.quality);
    form.append("output_format", "jpeg");
    form.append("n", "1");

    const res = await fetchWithRetry(this.name, "https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
    });
    const json = (await res.json()) as { data?: { b64_json?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new NoImageError(this.name, "empty response");
    return Buffer.from(b64, "base64");
  }
}
