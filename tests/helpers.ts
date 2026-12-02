import sharp from "sharp";
import { createLogger } from "@/lib/logger";
import type { Storage } from "@/lib/storage";

/** In-memory Storage for tests. */
export class MemoryStorage implements Pick<Storage, "get" | "put" | "size" | "delete"> {
  files = new Map<string, Buffer>();
  async put(key: string, body: Buffer) {
    this.files.set(key, body);
  }
  async get(key: string) {
    const f = this.files.get(key);
    if (!f) throw new Error(`missing ${key}`);
    return f;
  }
  async size(key: string) {
    return this.files.get(key)?.length ?? null;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}

/** A simple synthetic "room" photo: walls, floor, a window. */
export async function fakeRoomPhoto(width = 1500, height = 1000) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#efe9df"/>
    <rect y="${height * 0.7}" width="100%" height="${height * 0.3}" fill="#c9a97c"/>
    <rect x="${width * 0.4}" y="${height * 0.2}" width="${width * 0.2}" height="${height * 0.3}" fill="#bcd7e6" stroke="#fff" stroke-width="12"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

export const quietLog = createLogger({ test: true });
