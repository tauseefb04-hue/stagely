import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { listing, staging } from "@/lib/db/schema";
import { HttpError, notFound, route } from "@/lib/http";
import { downloadName } from "@/lib/listings";
import { requireUser } from "@/lib/session";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/stagings/:id/download?variant=mls|clean|empty → redirect to a signed download URL. */
export const GET = route<Ctx>(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const variant = new URL(req.url).searchParams.get("variant") ?? "mls";
  if (variant !== "mls" && variant !== "clean" && variant !== "empty") throw new HttpError(400, "Unknown variant");

  const [row] = await db
    .select({ st: staging, title: listing.title })
    .from(staging)
    .innerJoin(listing, eq(listing.id, staging.listingId))
    .where(and(eq(staging.id, id), eq(staging.userId, user.id)));
  if (!row) throw notFound("Staging not found");

  const key = variant === "mls" ? row.st.watermarkedKey : variant === "clean" ? row.st.resultKey : row.st.emptyKey;
  if (!key) throw notFound("That file isn't available for this photo");

  const url = await storage().getReadUrl(key, {
    downloadName: downloadName(row.title, row.st, variant),
    expiresInSec: 300,
  });
  return NextResponse.redirect(new URL(url, req.url), 302);
});
