import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertSafeKey, type Storage, type UploadTarget } from "./types";

/**
 * Filesystem storage for local development and single-server self-hosting.
 * Browser reads/writes go through /api/storage/local/<key> with an HMAC-signed,
 * expiring token so files are never publicly enumerable.
 */
export class LocalStorage implements Storage {
  constructor(
    private readonly root: string,
    private readonly secret: string,
    private readonly baseUrl: string,
  ) {}

  private file(key: string) {
    return path.join(path.resolve(this.root), assertSafeKey(key));
  }

  async put(key: string, body: Buffer) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, body);
  }

  async get(key: string) {
    return readFile(this.file(key));
  }

  async size(key: string) {
    try {
      return (await stat(this.file(key))).size;
    } catch {
      return null;
    }
  }

  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }

  async getReadUrl(key: string, opts: { downloadName?: string; expiresInSec?: number } = {}) {
    // Expiry is bucketed to the hour so the URL is stable between polls (lets the browser cache images).
    const ttl = opts.expiresInSec ?? 3600;
    const now = Math.floor(Date.now() / 1000);
    const exp = Math.ceil(now / 3600) * 3600 + ttl;
    return this.signedUrlAt("get", key, exp, opts.downloadName);
  }

  async getUploadTarget(key: string, contentType: string): Promise<UploadTarget> {
    return {
      url: this.signedUrl("put", key, 900),
      method: "PUT",
      headers: { "Content-Type": contentType },
    };
  }

  private signedUrl(op: "get" | "put", key: string, ttlSec: number, downloadName?: string) {
    return this.signedUrlAt(op, key, Math.floor(Date.now() / 1000) + ttlSec, downloadName);
  }

  private signedUrlAt(op: "get" | "put", key: string, exp: number, downloadName?: string) {
    assertSafeKey(key);
    const sig = signLocal(this.secret, op, key, exp, downloadName);
    const params = new URLSearchParams({ exp: String(exp), sig });
    if (downloadName) params.set("dl", downloadName);
    return `${this.baseUrl}/api/storage/local/${key}?${params.toString()}`;
  }
}

export function signLocal(secret: string, op: string, key: string, exp: number, downloadName?: string) {
  return createHmac("sha256", secret)
    .update(`${op}\n${key}\n${exp}\n${downloadName ?? ""}`)
    .digest("base64url");
}

export function verifyLocal(
  secret: string,
  op: "get" | "put",
  key: string,
  exp: number,
  sig: string,
  downloadName?: string,
) {
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const expected = Buffer.from(signLocal(secret, op, key, exp, downloadName));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
