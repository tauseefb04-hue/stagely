import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { listing } from "@/lib/db/schema";
import { readJson, route } from "@/lib/http";
import { newId } from "@/lib/ids";
import { listListings } from "@/lib/listings";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  return NextResponse.json({ listings: await listListings(user.id) });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const { title } = z.object({ title: z.string().trim().min(1, "Give the listing a name").max(200) }).parse(await readJson(req));
  const [row] = await db.insert(listing).values({ id: newId("lst"), userId: user.id, title }).returning();
  return NextResponse.json({ listing: { id: row!.id, title: row!.title } }, { status: 201 });
});
