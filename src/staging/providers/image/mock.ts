import sharp from "sharp";
import type { ImageEditor, ImageEditRequest } from "./types";

/**
 * Offline stand-in for development and tests. It doesn't call any AI: it draws
 * simple furniture silhouettes onto the photo so the whole pipeline (QC loop,
 * watermarking, downloads, UI) can be exercised without API keys.
 */
export class MockImageEditor implements ImageEditor {
  readonly name = "mock";
  calls: ImageEditRequest[] = [];

  constructor(private readonly delayMs = 400) {}

  async edit(req: ImageEditRequest): Promise<Buffer> {
    this.calls.push(req);
    await new Promise((r) => setTimeout(r, this.delayMs));
    const meta = await sharp(req.image).metadata();
    const w = meta.width ?? req.width;
    const h = meta.height ?? req.height;
    const declutter = /remove all furniture/i.test(req.prompt);

    if (declutter) {
      return sharp(req.image).modulate({ brightness: 1.06, saturation: 0.85 }).jpeg({ quality: 90 }).toBuffer();
    }

    const u = w / 100;
    const floorY = h * 0.78;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <ellipse cx="${w * 0.5}" cy="${floorY + 4 * u}" rx="${34 * u}" ry="${6 * u}" fill="#c8b89a" opacity="0.85"/>
      <rect x="${w * 0.28}" y="${floorY - 12 * u}" width="${44 * u}" height="${12 * u}" rx="${2 * u}" fill="#8a8f86"/>
      <rect x="${w * 0.28}" y="${floorY - 18 * u}" width="${44 * u}" height="${7 * u}" rx="${2 * u}" fill="#9aa096"/>
      <rect x="${w * 0.26}" y="${floorY - 14 * u}" width="${4 * u}" height="${14 * u}" rx="${1.5 * u}" fill="#7c8179"/>
      <rect x="${w * 0.70}" y="${floorY - 14 * u}" width="${4 * u}" height="${14 * u}" rx="${1.5 * u}" fill="#7c8179"/>
      <rect x="${w * 0.42}" y="${floorY + 1 * u}" width="${16 * u}" height="${2 * u}" fill="#6b4f36"/>
      <rect x="${w * 0.80}" y="${floorY - 26 * u}" width="${1 * u}" height="${26 * u}" fill="#2b2b2b"/>
      <path d="M ${w * 0.78} ${floorY - 26 * u} L ${w * 0.83} ${floorY - 26 * u} L ${w * 0.82} ${floorY - 31 * u} L ${w * 0.79} ${floorY - 31 * u} Z" fill="#f1e7d0"/>
      <circle cx="${w * 0.16}" cy="${floorY - 12 * u}" r="${6 * u}" fill="#5f7a4e"/>
      <rect x="${w * 0.14}" y="${floorY - 7 * u}" width="${4 * u}" height="${7 * u}" fill="#a4502b"/>
      <text x="${w * 0.5}" y="${h * 0.08}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${2.2 * u}" fill="#ffffff" text-anchor="middle" opacity="0.8">MOCK STAGING — set IMAGE_PROVIDER for real results</text>
    </svg>`;
    return sharp(req.image)
      .modulate({ brightness: 1.03, saturation: 1.05 })
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .jpeg({ quality: 90 })
      .toBuffer();
  }
}
