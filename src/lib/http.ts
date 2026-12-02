import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { env } from "@/env";
import { InsufficientCreditsError } from "./credits";
import { InvalidImageError } from "./images";
import { logger } from "./logger";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound = (what = "Not found") => new HttpError(404, what, "not_found");

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/**
 * Wraps a route handler with: same-origin check for mutations (CSRF defense in
 * depth on top of SameSite cookies), and consistent JSON error responses.
 */
export function route<C = unknown>(handler: Handler<C>, opts: { skipOriginCheck?: boolean } = {}): Handler<C> {
  return async (req, ctx) => {
    try {
      if (!opts.skipOriginCheck && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        assertSameOrigin(req);
      }
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients / same-origin navigations without Origin
  const allowed = new Set([new URL(env().APP_URL).origin, new URL(req.url).origin]);
  if (!allowed.has(origin)) throw new HttpError(403, "Cross-origin request blocked", "bad_origin");
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid request", code: "validation_error", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  if (err instanceof InsufficientCreditsError) {
    return NextResponse.json(
      { error: `You need ${err.needed} credit${err.needed === 1 ? "" : "s"} but have ${err.available}.`, code: "insufficient_credits", needed: err.needed, available: err.available },
      { status: 402 },
    );
  }
  if (err instanceof InvalidImageError) {
    return NextResponse.json({ error: err.message, code: "invalid_image" }, { status: 422 });
  }
  logger.error("http.unhandled", { err });
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "internal" }, { status: 500 });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON", "bad_json");
  }
}
