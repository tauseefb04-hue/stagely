import { NextResponse } from "next/server";
import { env } from "@/env";
import { verifyLocal } from "@/lib/storage/local";
import { assertSafeKey, storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ key: string[] }> };

async function resolve(req: Request, ctx: Ctx, op: "get" | "put") {
  const e = env();
  if (e.STORAGE_DRIVER !== "local") return { error: new NextResponse("Not found", { status: 404 }) } as const;
  const { key: parts } = await ctx.params;
  let key: string;
  try {
    key = assertSafeKey(parts.map(decodeURIComponent).join("/"));
  } catch {
    return { error: new NextResponse("Bad key", { status: 400 }) } as const;
  }
  const url = new URL(req.url);
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig") ?? "";
  const dl = url.searchParams.get("dl") ?? undefined;
  if (!verifyLocal(e.BETTER_AUTH_SECRET, op, key, exp, sig, dl)) {
    return { error: new NextResponse("Link expired or invalid", { status: 403 }) } as const;
  }
  return { key, dl } as const;
}

function contentTypeFor(key: string) {
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

/** Serves a file from local storage (signed URL required). */
export async function GET(req: Request, ctx: Ctx) {
  const r = await resolve(req, ctx, "get");
  if ("error" in r) return r.error;
  const size = await storage().size(r.key);
  if (size === null) return new NextResponse("Not found", { status: 404 });
  const body = await storage().get(r.key);
  const headers: Record<string, string> = {
    "Content-Type": contentTypeFor(r.key),
    "Content-Length": String(body.length),
    "Cache-Control": "private, max-age=3600, immutable",
  };
  if (r.dl) headers["Content-Disposition"] = `attachment; filename="${r.dl.replace(/[^\w.-]/g, "_")}"`;
  return new NextResponse(new Uint8Array(body), { headers });
}

/** Receives a direct upload into local storage (signed URL required). */
export async function PUT(req: Request, ctx: Ctx) {
  const r = await resolve(req, ctx, "put");
  if ("error" in r) return r.error;
  const max = env().MAX_UPLOAD_MB * 1024 * 1024;
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > max) return new NextResponse("File too large", { status: 413 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > max) return new NextResponse("File too large", { status: 413 });
  await storage().put(r.key, buf, req.headers.get("content-type") ?? "application/octet-stream");
  return new NextResponse(null, { status: 200 });
}
