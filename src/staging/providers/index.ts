import { env } from "@/env";
import { GeminiImageEditor } from "./image/gemini";
import { MockImageEditor } from "./image/mock";
import { OpenAIImageEditor } from "./image/openai";
import type { ImageEditor } from "./image/types";
import { AnthropicVision } from "./vision/anthropic";
import { GeminiVision } from "./vision/gemini";
import { MockVision } from "./vision/mock";
import type { VisionModel } from "./vision/types";

export type { ImageEditor } from "./image/types";
export type { VisionModel } from "./vision/types";

/**
 * Picks providers from env. Explicit IMAGE_PROVIDER / VISION_PROVIDER win;
 * otherwise the first provider with an API key is used. Mock providers are only
 * chosen automatically outside production.
 */
export function createProviders(): { imageEditor: ImageEditor; vision: VisionModel } {
  const e = env();
  const prod = e.NODE_ENV === "production";

  const imageKind = e.IMAGE_PROVIDER ?? (e.GEMINI_API_KEY ? "gemini" : e.OPENAI_API_KEY ? "openai" : prod ? undefined : "mock");
  const visionKind =
    e.VISION_PROVIDER ?? (e.ANTHROPIC_API_KEY ? "anthropic" : e.GEMINI_API_KEY ? "gemini" : prod ? undefined : "mock");

  let imageEditor: ImageEditor;
  switch (imageKind) {
    case "gemini":
      imageEditor = new GeminiImageEditor(required("GEMINI_API_KEY", e.GEMINI_API_KEY), e.GEMINI_IMAGE_MODEL, e.GEMINI_IMAGE_SIZE);
      break;
    case "openai":
      imageEditor = new OpenAIImageEditor(required("OPENAI_API_KEY", e.OPENAI_API_KEY), e.OPENAI_IMAGE_MODEL, e.OPENAI_IMAGE_QUALITY);
      break;
    case "mock":
      imageEditor = new MockImageEditor();
      break;
    default:
      throw new Error("No image provider configured: set GEMINI_API_KEY or OPENAI_API_KEY (or IMAGE_PROVIDER=mock).");
  }

  let vision: VisionModel;
  switch (visionKind) {
    case "anthropic":
      vision = new AnthropicVision(required("ANTHROPIC_API_KEY", e.ANTHROPIC_API_KEY), e.ANTHROPIC_MODEL);
      break;
    case "gemini":
      vision = new GeminiVision(required("GEMINI_API_KEY", e.GEMINI_API_KEY), e.GEMINI_VISION_MODEL);
      break;
    case "mock":
      vision = new MockVision({ failFirst: e.MOCK_QC_FAIL_FIRST });
      break;
    default:
      throw new Error("No vision provider configured: set ANTHROPIC_API_KEY or GEMINI_API_KEY (or VISION_PROVIDER=mock).");
  }

  return { imageEditor, vision };
}

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required for the selected provider`);
  return value;
}
