import { count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/env";
import { db } from "@/lib/db";
import { photo } from "@/lib/db/schema";
import { HttpError, readJson, route } from "@/lib/http";
import { newId } from "@/lib/ids";
import { normalizeUpload, thumbnail } from "@/lib/images";
import { getOwnedListing } from "@/lib/listings";
import { requireUser } from "@/lib/session";
import { keys, storage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PHOTOS_PER_LISTING = 150;

type Ctx = { params: Promise<{ id: string }> };

/**
 * Step 2 of an upload: after the browser PUTs the file, register it. We
 * validate and normalize the image (EXIF rotation, strip GPS metadata, sRGB
 * JPEG) and create the photo record.
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireUser();
  const { id: listingId } = await ctx.params;
  await getOwnedListing(user.id, listingId);

  const body = z
    .object({ key: z.string().min(1).max(512), filename: z.string().max(255).optional() })
    .parse(await readJson(req));

  if (!body.key.startsWith(`${keys.userPrefix(user.id)}uploads/`)) {
    throw new HttpError(403, "That upload doesn't belong to you", "forbidden");
  }

  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(photo).where(eq(photo.listingId, listingId));
  if (n >= MAX_PHOTOS_PER_LISTING) {
    throw new HttpError(409, `A listing can have at most ${MAX_PHOTOS_PER_LISTING} photos.`, "too_many_photos");
  }

  const s = storage();
  const size = await s.size(body.key);
  if (size === null) throw new HttpError(400, "Upload not found — please try again.", "upload_missing");
  if (size > env().MAX_UPLOAD_MB * 1024 * 1024) {
    await s.delete(body.key);
    throw new HttpError(413, `Photos must be under ${env().MAX_UPLOAD_MB} MB.`, "too_large");
  }

  let normalized;
  try {
    normalized = await normalizeUpload(await s.get(body.key));
  } finally {
    // The raw upload is never needed again (and may contain GPS metadata).
    await s.delete(body.key).catch(() => {});
  }

  const photoId = newId("pho");
  const originalKey = keys.photoOriginal(user.id, photoId);
  const thumbKey = keys.photoThumb(user.id, photoId);
  await s.put(originalKey, normalized.jpeg, "image/jpeg");
  await s.put(thumbKey, await thumbnail(normalized.jpeg), "image/jpeg");

  const [row] = await db
    .insert(photo)
    .values({
      id: photoId,
      listingId,
      userId: user.id,
      filename: body.filename?.replace(/[^\w .()-]/g, "").slice(0, 120) || null,
      originalKey,
      thumbKey,
      width: normalized.width,
      height: normalized.height,
    })
    .returning();

  return NextResponse.json(
    {
      photo: {
        id: row!.id,
        filename: row!.filename,
        width: row!.width,
        height: row!.height,
        createdAt: row!.createdAt.toISOString(),
        urls: { original: await s.getReadUrl(originalKey), thumb: await s.getReadUrl(thumbKey) },
        stagings: [],
      },
    },
    { status: 201 },
  );
});
