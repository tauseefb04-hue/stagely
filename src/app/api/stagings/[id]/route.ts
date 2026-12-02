import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { refundStaging } from "@/lib/credits";
import { db } from "@/lib/db";
import { staging } from "@/lib/db/schema";
import { HttpError, notFound, route } from "@/lib/http";
import { toStagingDTO } from "@/lib/listings";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const [row] = await db.select().from(staging).where(and(eq(staging.id, id), eq(staging.userId, user.id)));
  if (!row) throw notFound("Staging not found");
  return NextResponse.json({ staging: await toStagingDTO(row) });
});

/** Cancels a job that hasn't started yet and refunds it. */
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const [row] = await db
    .update(staging)
    .set({ status: "failed", error: "Cancelled", progress: null, finishedAt: new Date() })
    .where(and(eq(staging.id, id), eq(staging.userId, user.id), eq(staging.status, "queued")))
    .returning({ id: staging.id });
  if (!row) throw new HttpError(409, "Only queued jobs can be cancelled", "not_cancellable");
  await refundStaging(id, "Refund: cancelled");
  return NextResponse.json({ ok: true });
});
