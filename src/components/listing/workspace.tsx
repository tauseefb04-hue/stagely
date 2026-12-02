"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, putWithProgress } from "@/lib/api-client";
import type { ListingDTO, PhotoDTO, StagingDTO } from "@/lib/listings";
import { Button, cn } from "../ui";
import { PhotoCard, UploadCard, type UploadItem } from "./photo-card";
import { PhotoViewer } from "./photo-viewer";
import { StagePanel, type StageOptions } from "./stage-panel";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const UPLOAD_CONCURRENCY = 3;
const POLL_MS = 3000;

export const isActive = (s: StagingDTO) => s.status === "queued" || s.status === "processing";

export function ListingWorkspace({
  initial,
  initialCredits,
  billingEnabled,
}: {
  initial: ListingDTO;
  initialCredits: number;
  billingEnabled: boolean;
}) {
  const router = useRouter();
  const [listing, setListing] = useState(initial);
  const [credits, setCredits] = useState(initialCredits);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [viewer, setViewer] = useState<{ photoId: string; stagingId?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const anyActive = listing.photos.some((p) => p.stagings.some(isActive));

  /* ---------------- polling ---------------- */
  const refresh = useCallback(async () => {
    const data = await api<{ listing: ListingDTO; credits: number }>(`/api/listings/${listing.id}`);
    setListing(data.listing);
    setCredits(data.credits);
  }, [listing.id]);

  const wasActive = useRef(anyActive);
  useEffect(() => {
    if (wasActive.current && !anyActive) router.refresh(); // update header credit count after refunds
    wasActive.current = anyActive;
    if (!anyActive) return;
    const t = setInterval(() => refresh().catch(() => {}), POLL_MS);
    return () => clearInterval(t);
  }, [anyActive, refresh, router]);

  /* ---------------- uploads ---------------- */
  const addPhoto = (photo: PhotoDTO) => {
    setListing((l) => ({ ...l, photos: [...l.photos, photo] }));
    setSelected((s) => new Set(s).add(photo.id));
  };

  const updateUpload = (id: string, patch: Partial<UploadItem>) =>
    setUploads((u) => u.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  async function uploadOne(item: UploadItem, file: File) {
    try {
      const target = await api<{ key: string; url: string; headers: Record<string, string> }>("/api/uploads", {
        method: "POST",
        body: { filename: file.name, contentType: file.type, size: file.size },
      });
      await putWithProgress(target.url, file, target.headers, (f) => updateUpload(item.id, { progress: f }));
      updateUpload(item.id, { status: "processing", progress: 1 });
      const { photo } = await api<{ photo: PhotoDTO }>(`/api/listings/${listing.id}/photos`, {
        method: "POST",
        body: { key: target.key, filename: file.name },
      });
      addPhoto(photo);
      setUploads((u) => u.filter((x) => x.id !== item.id));
      URL.revokeObjectURL(item.preview);
    } catch (err) {
      updateUpload(item.id, { status: "error", error: (err as Error).message });
    }
  }

  function handleFiles(list: FileList | File[]) {
    const files = Array.from(list);
    const rejected = files.filter((f) => !ACCEPTED.includes(f.type));
    if (rejected.length) {
      setNotice(
        `${rejected.length} file${rejected.length === 1 ? " was" : "s were"} skipped — only JPG, PNG and WebP are supported${
          rejected.some((f) => /heic|heif/i.test(f.type + f.name)) ? " (export iPhone HEIC photos as JPG)" : ""
        }.`,
      );
    }
    const items = files
      .filter((f) => ACCEPTED.includes(f.type))
      .map((file) => ({
        file,
        item: { id: Math.random().toString(36).slice(2), name: file.name, preview: URL.createObjectURL(file), progress: 0, status: "uploading" as const },
      }));
    if (!items.length) return;
    setUploads((u) => [...u, ...items.map((i) => i.item)]);

    // Simple worker pool.
    const queue = [...items];
    const run = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await uploadOne(next.item, next.file);
    };
    for (let i = 0; i < Math.min(UPLOAD_CONCURRENCY, queue.length); i++) void run();
  }

  /* ---------------- staging ---------------- */
  async function stage(opts: StageOptions) {
    const photoIds = [...selected];
    const { stagings } = await api<{ stagings: StagingDTO[] }>("/api/stagings", {
      method: "POST",
      body: { photoIds, ...opts },
    });
    const byPhoto = new Map(stagings.map((s) => [s.photoId, s]));
    setListing((l) => ({
      ...l,
      photos: l.photos.map((p) => (byPhoto.has(p.id) ? { ...p, stagings: [byPhoto.get(p.id)!, ...p.stagings] } : p)),
    }));
    setCredits((c) => c - stagings.length);
    setSelected(new Set());
    router.refresh();
  }

  /* ---------------- listing actions ---------------- */
  const [editingTitle, setEditingTitle] = useState(false);
  async function saveTitle(title: string) {
    setEditingTitle(false);
    if (!title.trim() || title === listing.title) return;
    setListing((l) => ({ ...l, title }));
    await api(`/api/listings/${listing.id}`, { method: "PATCH", body: { title } }).catch(() => {});
  }
  async function deleteListing() {
    if (!confirm(`Delete "${listing.title}" and all of its photos? This can't be undone.`)) return;
    await api(`/api/listings/${listing.id}`, { method: "DELETE" });
    router.push("/dashboard");
    router.refresh();
  }
  async function deletePhoto(photoId: string) {
    await api(`/api/photos/${photoId}`, { method: "DELETE" });
    setViewer(null);
    setSelected((s) => {
      const n = new Set(s);
      n.delete(photoId);
      return n;
    });
    await refresh();
  }
  async function cancelStaging(stagingId: string) {
    await api(`/api/stagings/${stagingId}`, { method: "DELETE" });
    await refresh();
  }

  const allSelected = listing.photos.length > 0 && selected.size === listing.photos.length;
  const viewerPhoto = useMemo(() => listing.photos.find((p) => p.id === viewer?.photoId), [listing.photos, viewer]);
  const stats = useMemo(() => {
    const all = listing.photos.flatMap((p) => p.stagings);
    return { active: all.filter(isActive).length, done: all.filter((s) => s.status === "succeeded" || s.status === "needs_review").length };
  }, [listing.photos]);

  return (
    <main
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link href="/dashboard" className="text-sm text-muted hover:text-ink">
          ← Listings
        </Link>
      </div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {editingTitle ? (
            <input
              autoFocus
              defaultValue={listing.title}
              maxLength={200}
              onBlur={(e) => saveTitle(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveTitle(e.currentTarget.value);
                if (e.key === "Escape") setEditingTitle(false);
              }}
              className="w-full rounded-md border border-line bg-card px-2 font-display text-3xl font-semibold"
            />
          ) : (
            <h1
              className="cursor-text truncate font-display text-3xl font-semibold"
              title="Click to rename"
              onClick={() => setEditingTitle(true)}
            >
              {listing.title}
            </h1>
          )}
          <p className="mt-1 text-sm text-muted">
            {listing.photos.length} photo{listing.photos.length === 1 ? "" : "s"} · {stats.done} staged
            {stats.active > 0 && ` · ${stats.active} in progress`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => fileInput.current?.click()}>
            Upload photos
          </Button>
          <Button variant="danger" onClick={deleteListing} aria-label="Delete listing">
            Delete
          </Button>
        </div>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept={ACCEPTED.join(",")}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {notice && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-lg bg-warn-50 px-3 py-2 text-sm text-warn" role="status">
          {notice}
          <button onClick={() => setNotice(null)} aria-label="Dismiss" className="shrink-0">
            ✕
          </button>
        </div>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px]">
        {/* Photos */}
        <section aria-label="Photos">
          {listing.photos.length === 0 && uploads.length === 0 ? (
            <button
              onClick={() => fileInput.current?.click()}
              className={cn(
                "flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-20 text-center transition-colors",
                dragOver ? "border-brand bg-brand-50" : "border-line bg-card hover:border-muted",
              )}
            >
              <svg viewBox="0 0 24 24" className="size-10 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="mt-4 text-lg font-semibold">Drop room photos here</span>
              <span className="mt-1 text-sm text-muted">or click to browse · JPG, PNG or WebP · wide, well-lit shots work best</span>
            </button>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between text-sm">
                <button
                  className="text-muted hover:text-ink"
                  onClick={() => setSelected(allSelected ? new Set() : new Set(listing.photos.map((p) => p.id)))}
                >
                  {allSelected ? "Clear selection" : "Select all"}
                </button>
                <span className="text-muted">{selected.size} selected</span>
              </div>
              <div
                className={cn(
                  "grid gap-4 rounded-2xl sm:grid-cols-2 xl:grid-cols-3",
                  dragOver && "outline-2 outline-offset-4 outline-dashed outline-brand",
                )}
              >
                {listing.photos.map((p) => (
                  <PhotoCard
                    key={p.id}
                    photo={p}
                    selected={selected.has(p.id)}
                    onToggle={() =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (n.has(p.id)) n.delete(p.id);
                        else n.add(p.id);
                        return n;
                      })
                    }
                    onOpen={() => setViewer({ photoId: p.id, stagingId: p.stagings[0]?.id })}
                  />
                ))}
                {uploads.map((u) => (
                  <UploadCard key={u.id} item={u} onDismiss={() => setUploads((x) => x.filter((y) => y.id !== u.id))} />
                ))}
                <button
                  onClick={() => fileInput.current?.click()}
                  className="flex aspect-[3/2] flex-col items-center justify-center rounded-xl border-2 border-dashed border-line text-sm text-muted hover:border-muted hover:text-ink"
                >
                  <span className="text-2xl leading-none">+</span>
                  Add photos
                </button>
              </div>
            </>
          )}
        </section>

        {/* Controls */}
        <StagePanel
          selectedCount={selected.size}
          credits={credits}
          billingEnabled={billingEnabled}
          onStage={stage}
        />
      </div>

      {viewerPhoto && (
        <PhotoViewer
          photo={viewerPhoto}
          stagingId={viewer?.stagingId}
          onSelectStaging={(id) => setViewer({ photoId: viewerPhoto.id, stagingId: id })}
          onClose={() => setViewer(null)}
          onDeletePhoto={() => deletePhoto(viewerPhoto.id)}
          onCancelStaging={cancelStaging}
          onRestage={() => {
            setSelected(new Set([viewerPhoto.id]));
            setViewer(null);
          }}
        />
      )}
    </main>
  );
}
