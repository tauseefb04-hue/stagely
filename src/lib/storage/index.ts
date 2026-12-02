import { env } from "@/env";
import { LocalStorage } from "./local";
import { S3Storage } from "./s3";
import type { Storage } from "./types";

export type { Storage, UploadTarget } from "./types";
export { assertSafeKey } from "./types";

let instance: Storage | undefined;

export function storage(): Storage {
  if (instance) return instance;
  const e = env();
  instance =
    e.STORAGE_DRIVER === "s3"
      ? new S3Storage({
          bucket: e.S3_BUCKET!,
          region: e.S3_REGION,
          endpoint: e.S3_ENDPOINT,
          accessKeyId: e.S3_ACCESS_KEY_ID!,
          secretAccessKey: e.S3_SECRET_ACCESS_KEY!,
          forcePathStyle: e.S3_FORCE_PATH_STYLE,
        })
      : // Relative URLs keep uploads same-origin (no CORS) whatever host the app is served on.
        new LocalStorage(e.LOCAL_STORAGE_DIR, e.BETTER_AUTH_SECRET, "");
  return instance;
}

/** Storage key layout. Everything a user owns lives under `u/<userId>/`. */
export const keys = {
  upload: (userId: string, uploadId: string, ext: string) => `u/${userId}/uploads/${uploadId}.${ext}`,
  photoOriginal: (userId: string, photoId: string) => `u/${userId}/photos/${photoId}/original.jpg`,
  photoThumb: (userId: string, photoId: string) => `u/${userId}/photos/${photoId}/thumb.jpg`,
  stagingFile: (userId: string, stagingId: string, name: string) => `u/${userId}/stagings/${stagingId}/${name}`,
  userPrefix: (userId: string) => `u/${userId}/`,
};
