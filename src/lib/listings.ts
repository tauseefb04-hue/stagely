import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { getStyle, ROOM_LABELS, isRoomType } from "@/staging/styles";
import { db } from "./db";
import { listing, photo, staging, type Photo, type Staging } from "./db/schema";
import { notFound } from "./http";
import { storage } from "./storage";

export interface StagingDTO {
  id: string;
  photoId: string;
  status: Staging["status"];
  progress: string | null;
  error: string | null;
  mode: Staging["mode"];
  style: string;
  styleName: string;
  roomType: string | null;
  roomLabel: string | null;
  qcScore: number | null;
  refunded: boolean;
  notes: string | null;
  createdAt: string;
  finishedAt: string | null;
  attempts: { step: string; n: number; passed: boolean; score: number; summary: string; issues: { severity: string; description: string }[] }[];
  urls: { thumb?: string; result?: string; watermarked?: string; empty?: string };
}

export interface PhotoDTO {
  id: string;
  filename: string | null;
  width: number;
  height: number;
  createdAt: string;
  urls: { original: string; thumb: string };
  stagings: StagingDTO[];
}

export interface ListingDTO {
  id: string;
  title: string;
  createdAt: string;
  photos: PhotoDTO[];
}

export async function getOwnedListing(userId: string, listingId: string) {
  const [row] = await db
    .select()
    .from(listing)
    .where(and(eq(listing.id, listingId), eq(listing.userId, userId)));
  if (!row) throw notFound("Listing not found");
  return row;
}

export async function listListings(userId: string) {
  const rows = await db
    .select({
      id: listing.id,
      title: listing.title,
      createdAt: listing.createdAt,
      photoCount: sql<number>`(select count(*)::int from ${photo} where ${photo.listingId} = ${listing.id})`,
      stagedCount: sql<number>`(select count(*)::int from ${staging} where ${staging.listingId} = ${listing.id} and ${staging.status} in ('succeeded','needs_review'))`,
      activeCount: sql<number>`(select count(*)::int from ${staging} where ${staging.listingId} = ${listing.id} and ${staging.status} in ('queued','processing'))`,
      coverKey: sql<string | null>`(select ${photo.thumbKey} from ${photo} where ${photo.listingId} = ${listing.id} order by ${photo.createdAt} limit 1)`,
      coverStagedKey: sql<string | null>`(select ${staging.thumbKey} from ${staging} where ${staging.listingId} = ${listing.id} and ${staging.thumbKey} is not null order by ${staging.finishedAt} desc limit 1)`,
    })
    .from(listing)
    .where(eq(listing.userId, userId))
    .orderBy(desc(listing.createdAt));

  const s = storage();
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      title: r.title,
      createdAt: r.createdAt.toISOString(),
      photoCount: r.photoCount,
      stagedCount: r.stagedCount,
      activeCount: r.activeCount,
      coverUrl: r.coverStagedKey ? await s.getReadUrl(r.coverStagedKey) : r.coverKey ? await s.getReadUrl(r.coverKey) : null,
    })),
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "photo";
}

export async function toStagingDTO(st: Staging): Promise<StagingDTO> {
  const s = storage();
  const style = getStyle(st.style);
  const room = st.roomType ?? st.detectedRoomType;
  const urls: StagingDTO["urls"] = {};
  if (st.thumbKey) urls.thumb = await s.getReadUrl(st.thumbKey);
  if (st.resultKey) urls.result = await s.getReadUrl(st.resultKey);
  if (st.watermarkedKey) urls.watermarked = await s.getReadUrl(st.watermarkedKey);
  if (st.emptyKey) urls.empty = await s.getReadUrl(st.emptyKey);
  return {
    id: st.id,
    photoId: st.photoId,
    status: st.status,
    progress: st.progress,
    error: st.error,
    mode: st.mode,
    style: st.style,
    styleName: style.name,
    roomType: room,
    roomLabel: isRoomType(room) ? ROOM_LABELS[room] : null,
    qcScore: st.qcScore,
    refunded: st.refunded,
    notes: st.notes,
    createdAt: st.createdAt.toISOString(),
    finishedAt: st.finishedAt?.toISOString() ?? null,
    attempts: st.attempts.map((a) => ({
      step: a.step,
      n: a.n,
      passed: a.passed,
      score: a.score,
      summary: a.summary,
      issues: a.issues.map((i) => ({ severity: i.severity, description: i.description })),
    })),
    urls,
  };
}

/** Download file name for a staging variant. */
export function downloadName(listingTitle: string, st: Staging, variant: "mls" | "clean" | "empty") {
  const room = st.roomType ?? st.detectedRoomType;
  const parts = [slug(listingTitle), slug(isRoomType(room) ? ROOM_LABELS[room] : "room")];
  if (variant !== "empty") parts.push(getStyle(st.style).id);
  parts.push(variant === "mls" ? "virtually-staged" : variant === "clean" ? "staged-unlabeled" : "empty");
  parts.push(st.id.slice(-6));
  return `${parts.join("-")}.jpg`;
}

async function toPhotoDTO(p: Photo, stagings: StagingDTO[]): Promise<PhotoDTO> {
  const s = storage();
  return {
    id: p.id,
    filename: p.filename,
    width: p.width,
    height: p.height,
    createdAt: p.createdAt.toISOString(),
    urls: { original: await s.getReadUrl(p.originalKey), thumb: await s.getReadUrl(p.thumbKey) },
    stagings,
  };
}

export async function getListingDetail(userId: string, listingId: string): Promise<ListingDTO> {
  const l = await getOwnedListing(userId, listingId);
  const photos = await db.select().from(photo).where(eq(photo.listingId, l.id)).orderBy(photo.createdAt);
  const stagings = photos.length
    ? await db
        .select()
        .from(staging)
        .where(inArray(staging.photoId, photos.map((p) => p.id)))
        .orderBy(desc(staging.createdAt))
    : [];

  const byPhoto = new Map<string, StagingDTO[]>();
  for (const st of stagings) {
    const dto = await toStagingDTO(st);
    byPhoto.set(st.photoId, [...(byPhoto.get(st.photoId) ?? []), dto]);
  }
  return {
    id: l.id,
    title: l.title,
    createdAt: l.createdAt.toISOString(),
    photos: await Promise.all(photos.map((p) => toPhotoDTO(p, byPhoto.get(p.id) ?? []))),
  };
}

export async function countActiveStagings(userId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(staging)
    .where(and(eq(staging.userId, userId), inArray(staging.status, ["queued", "processing"])));
  return row?.n ?? 0;
}
