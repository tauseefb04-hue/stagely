import { eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { photo, staging, type Staging } from "./db/schema";
import { logger } from "./logger";
import { storage } from "./storage";

function stagingKeys(st: Staging): string[] {
  return [st.resultKey, st.watermarkedKey, st.thumbKey, st.emptyKey, ...st.attempts.map((a) => a.key)].filter(
    (k): k is string => !!k,
  );
}

async function deleteKeys(keys: string[]) {
  const s = storage();
  const results = await Promise.allSettled(keys.map((k) => s.delete(k)));
  const failed = results.filter((r) => r.status === "rejected").length;
  if (failed) logger.warn("cleanup.delete_failed", { failed, total: keys.length });
}

/** Best-effort removal of a photo's files (DB rows are removed by cascade). */
export async function deleteStoredFilesForPhotos(photoIds: string[]) {
  if (!photoIds.length) return;
  const photos = await db.select().from(photo).where(inArray(photo.id, photoIds));
  const stagings = await db.select().from(staging).where(inArray(staging.photoId, photoIds));
  await deleteKeys([...photos.flatMap((p) => [p.originalKey, p.thumbKey]), ...stagings.flatMap(stagingKeys)]);
}

export async function deleteStoredFilesForListing(listingId: string) {
  const photos = await db.select({ id: photo.id }).from(photo).where(eq(photo.listingId, listingId));
  await deleteStoredFilesForPhotos(photos.map((p) => p.id));
}
