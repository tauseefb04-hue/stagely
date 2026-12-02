import { NextResponse } from "next/server";
import { getBalance } from "@/lib/credits";
import { route } from "@/lib/http";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name }, credits: await getBalance(user.id) });
});
