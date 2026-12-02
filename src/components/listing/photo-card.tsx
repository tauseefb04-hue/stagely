"use client";

import type { PhotoDTO, StagingDTO } from "@/lib/listings";
import { Badge, Spinner, cn } from "../ui";

export interface UploadItem {
  id: string;
  name: string;
  preview: string;
  progress: number;
  status: "uploading" | "processing" | "error";
  error?: string;
}

export function StatusBadge({ s }: { s: StagingDTO }) {
  switch (s.status) {
    case "queued":
      return <Badge>Queued</Badge>;
    case "processing":
      return (
        <Badge tone="brand">
          <Spinner className="size-3" /> Working
        </Badge>
      );
    case "succeeded":
      return <Badge tone="ok">Staged</Badge>;
    case "needs_review":
      return <Badge tone="warn">Check result</Badge>;
    case "failed":
      return <Badge tone="danger">{s.error === "Cancelled" ? "Cancelled" : "Failed"}</Badge>;
  }
}

export function PhotoCard({
  photo,
  selected,
  onToggle,
  onOpen,
}: {
  photo: PhotoDTO;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const latest = photo.stagings[0];
  const done = latest && (latest.status === "succeeded" || latest.status === "needs_review") && latest.urls.thumb;
  const active = latest && (latest.status === "queued" || latest.status === "processing");
  const versions = photo.stagings.filter((s) => s.urls.thumb).length;

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md",
        selected ? "border-brand ring-2 ring-brand" : "border-line",
      )}
    >
      <button onClick={onOpen} className="block w-full text-left" aria-label={`Open ${photo.filename ?? "photo"}`}>
        <div className="img-bg relative aspect-[3/2] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={done ? latest.urls.thumb : photo.urls.thumb} alt="" loading="lazy" className="size-full object-cover" />
          {active && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink/45 px-4 text-center text-sm font-medium text-white">
              <Spinner className="size-6" />
              <span>{latest.progress ?? (latest.status === "queued" ? "Queued" : "Working")}</span>
            </div>
          )}
          {done && (
            <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100">
              Compare
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{latest?.roomLabel ?? photo.filename ?? "Photo"}</p>
            <p className="truncate text-xs text-muted">
              {latest ? `${latest.mode === "declutter_only" ? "Emptied" : latest.styleName}` : "Not staged yet"}
              {versions > 1 && ` · ${versions} versions`}
            </p>
          </div>
          {latest && <StatusBadge s={latest} />}
        </div>
      </button>
      <label className="absolute left-2 top-2 flex size-7 cursor-pointer items-center justify-center rounded-md bg-white/90 shadow-sm">
        <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-[#1f3d2b]" aria-label="Select photo" />
      </label>
    </div>
  );
}

export function UploadCard({ item, onDismiss }: { item: UploadItem; onDismiss: () => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="img-bg relative aspect-[3/2]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.preview} alt="" className="size-full object-cover opacity-60" />
        {item.status !== "error" && (
          <div className="absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full bg-white/70">
            <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{item.name}</p>
          <p className={cn("truncate text-xs", item.status === "error" ? "text-danger" : "text-muted")}>
            {item.status === "uploading" ? "Uploading…" : item.status === "processing" ? "Preparing…" : item.error}
          </p>
        </div>
        {item.status === "error" ? (
          <button onClick={onDismiss} className="text-xs text-muted hover:text-ink">
            Dismiss
          </button>
        ) : (
          <Spinner className="size-4 text-muted" />
        )}
      </div>
    </div>
  );
}
