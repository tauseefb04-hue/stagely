import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getBalance, refundStaging } from "@/lib/credits";
import { db } from "@/lib/db";
import { listing, staging } from "@/lib/db/schema";
import { readJson, route } from "@/lib/http";
import { getListingDetail, getOwnedListing } from "@/lib/listings";
import { deleteStoredFilesForListing } from "@/lib/cleanup";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const [detail, credits] = await Promise.all([getListingDetail(user.id, id), getBalance(user.id)]);
  return NextResponse.json({ listing: detail, credits });
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await getOwnedListing(user.id, id);
  const { title } = z.object({ title: z.string().trim().min(1).max(200) }).parse(await readJson(req));
  await db.update(listing).set({ title }).where(eq(listing.id, id));
  return NextResponse.json({ ok: true });
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await getOwnedListing(user.id, id);
  // Don't charge for work that will never be delivered.
  const active = await db
    .select({ id: staging.id })
    .from(staging)
    .where(and(eq(staging.listingId, id), inArray(staging.status, ["queued", "processing"])));
  for (const st of active) await refundStaging(st.id, "Refund: listing deleted");
  await deleteStoredFilesForListing(id);
  await db.delete(listing).where(eq(listing.id, id));
  return NextResponse.json({ ok: true });
});
