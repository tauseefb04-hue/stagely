import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { deleteStoredFilesForPhotos } from "@/lib/cleanup";
import { refundStaging } from "@/lib/credits";
import { db } from "@/lib/db";
import { photo, staging } from "@/lib/db/schema";
import { notFound, route } from "@/lib/http";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const [row] = await db.select().from(photo).where(and(eq(photo.id, id), eq(photo.userId, user.id)));
  if (!row) throw notFound("Photo not found");

  const active = await db
    .select({ id: staging.id })
    .from(staging)
    .where(and(eq(staging.photoId, id), inArray(staging.status, ["queued", "processing"])));
  for (const st of active) await refundStaging(st.id, "Refund: photo deleted");

  await deleteStoredFilesForPhotos([id]);
  await db.delete(photo).where(eq(photo.id, id));
  return NextResponse.json({ ok: true });
});
