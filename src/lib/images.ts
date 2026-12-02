import sharp from "sharp";

// Refuse decompression bombs; 100 MP comfortably covers any real estate camera.
const PIXEL_LIMIT = 100_000_000;
sharp.cache(false);

export const ACCEPTED_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MIN_EDGE = 512;

export class InvalidImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidImageError";
  }
}

/**
 * Validates an uploaded photo and normalizes it: applies EXIF rotation, strips
 * metadata (incl. GPS), converts to sRGB JPEG, and caps the long edge.
 */
export async function normalizeUpload(input: Buffer, maxEdge = 4096) {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: PIXEL_LIMIT }).metadata();
  } catch {
    throw new InvalidImageError("This file isn't a readable image. Please upload a JPG, PNG or WebP photo.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new InvalidImageError(`Unsupported image format (${meta.format ?? "unknown"}). Use JPG, PNG or WebP.`);
  }
  const { data, info } = await sharp(input, { limitInputPixels: PIXEL_LIMIT })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .toColorspace("srgb")
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  if (Math.min(info.width, info.height) < MIN_EDGE) {
    throw new InvalidImageError(`Photo is too small (${info.width}×${info.height}). Use at least ${MIN_EDGE}px on the short side.`);
  }
  return { jpeg: data, width: info.width, height: info.height };
}

export async function imageSize(input: Buffer) {
  const meta = await sharp(input, { limitInputPixels: PIXEL_LIMIT }).metadata();
  if (!meta.width || !meta.height) throw new InvalidImageError("Could not read image dimensions");
  // Originals are stored already rotated, but honour EXIF orientation just in case.
  const swap = (meta.orientation ?? 1) >= 5;
  return swap ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height };
}

export async function thumbnail(input: Buffer, width = 640) {
  return sharp(input).resize({ width, withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
}

/** Downscaled JPEG sent to the models (keeps latency and token cost down). */
export async function modelInput(input: Buffer, maxEdge = 2048) {
  const { data, info } = await sharp(input)
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, width: info.width, height: info.height };
}

/** Smaller copy for vision-model review calls. */
export async function reviewInput(input: Buffer, maxEdge = 1280) {
  return sharp(input).resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
}

/**
 * Fits a generated image back to the source's exact aspect ratio (center crop of
 * any small ratio mismatch) at `width`×`height`.
 */
export async function fitTo(input: Buffer, width: number, height: number) {
  return sharp(input, { limitInputPixels: PIXEL_LIMIT })
    .rotate()
    .resize({ width, height, fit: "cover", position: "centre" })
    .toColorspace("srgb")
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

/** Output dimensions: the original aspect ratio with the long edge capped at `maxEdge`. */
export function outputSize(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export function closestAspectRatio<T extends string>(width: number, height: number, allowed: readonly T[]): T {
  const target = Math.log(width / height);
  let best = allowed[0]!;
  let bestDiff = Infinity;
  for (const r of allowed) {
    const [w, h] = r.split(":").map(Number) as [number, number];
    const diff = Math.abs(Math.log(w / h) - target);
    if (diff < bestDiff) {
      best = r;
      bestDiff = diff;
    }
  }
  return best;
}
