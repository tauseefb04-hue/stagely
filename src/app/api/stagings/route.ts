import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { chargeCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { photo, staging } from "@/lib/db/schema";
import { HttpError, readJson, route } from "@/lib/http";
import { newId } from "@/lib/ids";
import { countActiveStagings, toStagingDTO } from "@/lib/listings";
import { requireUser } from "@/lib/session";
import { ROOM_TYPES, STYLE_IDS } from "@/staging/styles";

export const dynamic = "force-dynamic";

const MAX_ACTIVE_PER_USER = 200;
const CREDITS_PER_PHOTO = 1;

const bodySchema = z.object({
  photoIds: z.array(z.string().min(1)).min(1, "Select at least one photo").max(50, "Stage at most 50 photos at a time"),
  mode: z.enum(["stage", "declutter_stage", "declutter_only"]),
  style: z.enum(STYLE_IDS),
  roomType: z.union([z.enum(ROOM_TYPES), z.literal("auto")]).default("auto"),
  notes: z.string().trim().max(500).optional(),
});

/** Queues staging jobs and charges credits up front (refunded automatically on failure). */
export const POST = route(async (req) => {
  const user = await requireUser();
  const body = bodySchema.parse(await readJson(req));
  const photoIds = [...new Set(body.photoIds)];

  const photos = await db
    .select({ id: photo.id, listingId: photo.listingId })
    .from(photo)
    .where(and(inArray(photo.id, photoIds), eq(photo.userId, user.id)));
  if (photos.length !== photoIds.length) throw new HttpError(404, "Some photos were not found", "not_found");

  if ((await countActiveStagings(user.id)) + photos.length > MAX_ACTIVE_PER_USER) {
    throw new HttpError(429, "You have a lot of photos in progress — wait for some to finish first.", "queue_full");
  }

  const rows = await db.transaction(async (tx) => {
    const values = photos.map((p) => ({
      id: newId("stg"),
      photoId: p.id,
      listingId: p.listingId,
      userId: user.id,
      mode: body.mode,
      style: body.style,
      roomType: body.roomType === "auto" ? null : body.roomType,
      notes: body.notes || null,
      creditsCharged: CREDITS_PER_PHOTO,
      progress: "Queued",
    }));
    await chargeCredits(tx, {
      userId: user.id,
      amount: values.length * CREDITS_PER_PHOTO,
      description: `Staging ${values.length} photo${values.length === 1 ? "" : "s"}`,
      stagingId: values.length === 1 ? values[0]!.id : undefined,
    });
    return tx.insert(staging).values(values).returning();
  });

  return NextResponse.json({ stagings: await Promise.all(rows.map((r) => toStagingDTO(r))) }, { status: 201 });
});
