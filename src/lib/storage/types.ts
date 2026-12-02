export interface UploadTarget {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
}

export interface Storage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Size in bytes, or null if the object does not exist. */
  size(key: string): Promise<number | null>;
  delete(key: string): Promise<void>;
  /** Short-lived URL the browser can GET. */
  getReadUrl(key: string, opts?: { downloadName?: string; expiresInSec?: number }): Promise<string>;
  /** Short-lived URL the browser can PUT a file to directly (keeps big uploads off the app server on S3). */
  getUploadTarget(key: string, contentType: string): Promise<UploadTarget>;
}

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,511}$/;

export function assertSafeKey(key: string): string {
  if (!SAFE_KEY.test(key) || key.includes("..") || key.includes("//")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return key;
}
