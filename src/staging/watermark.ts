import sharp from "sharp";
import { escapeHtml } from "@/lib/email";

/**
 * Adds a disclosure label (e.g. "Virtually Staged") to the bottom-left corner.
 * Most MLSs require virtually staged photos to be disclosed; a label on the
 * image itself survives syndication to Zillow, Realtor.com, etc.
 *
 * Text is rendered by librsvg through fontconfig, so the host needs at least
 * one sans-serif font installed (the Dockerfile installs DejaVu).
 */
export async function addDisclosureLabel(input: Buffer, text: string): Promise<Buffer> {
  const img = sharp(input);
  const meta = await img.metadata();
  const w = meta.width!;
  const h = meta.height!;
  let fontSize = Math.max(16, Math.round(Math.min(w, h * 1.5) * 0.024));
  // Keep long custom disclosures inside the frame.
  const maxFont = Math.floor((w * 0.9) / (text.length * 0.58 + 1.6));
  fontSize = Math.max(8, Math.min(fontSize, maxFont));
  const padX = Math.round(fontSize * 0.8);
  const padY = Math.round(fontSize * 0.5);
  // Approximate text width (sans-serif avg glyph ≈ 0.56em) — generous so text never clips.
  const textW = Math.round(text.length * fontSize * 0.58);
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const margin = Math.round(fontSize * 0.9);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${boxW}" height="${boxH}">
    <rect x="0" y="0" width="${boxW}" height="${boxH}" rx="${Math.round(boxH / 2)}" fill="#000" fill-opacity="0.55"/>
    <text x="${boxW / 2}" y="${boxH / 2}" dy="0.35em" text-anchor="middle"
      font-family="DejaVu Sans, Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="600"
      letter-spacing="0.02em" fill="#fff">${escapeHtml(text)}</text>
  </svg>`;

  return img
    .composite([{ input: Buffer.from(svg), left: margin, top: h - boxH - margin }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}
