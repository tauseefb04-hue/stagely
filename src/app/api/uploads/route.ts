import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/env";
import { readJson, route } from "@/lib/http";
import { newId } from "@/lib/ids";
import { ACCEPTED_UPLOAD_TYPES } from "@/lib/images";
import { requireUser } from "@/lib/session";
import { keys, storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const EXT: Record<(typeof ACCEPTED_UPLOAD_TYPES)[number], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Step 1 of an upload: get a short-lived URL to PUT the file to. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const maxBytes = env().MAX_UPLOAD_MB * 1024 * 1024;
  const body = z
    .object({
      filename: z.string().max(255),
      contentType: z.enum(ACCEPTED_UPLOAD_TYPES, {
        errorMap: () => ({ message: "Only JPG, PNG and WebP photos are supported (convert HEIC photos to JPG first)." }),
      }),
      size: z.number().int().positive().max(maxBytes, `Photos must be under ${env().MAX_UPLOAD_MB} MB.`),
    })
    .parse(await readJson(req));

  const key = keys.upload(user.id, newId("up"), EXT[body.contentType]);
  const target = await storage().getUploadTarget(key, body.contentType);
  return NextResponse.json({ key, ...target });
});
