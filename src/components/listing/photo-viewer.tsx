"use client";

import { useEffect, useRef, useState } from "react";
import type { PhotoDTO, StagingDTO } from "@/lib/listings";
import { BeforeAfter } from "../before-after";
import { Badge, Button, Spinner, buttonClass, cn } from "../ui";
import { StatusBadge } from "./photo-card";

type View = "staged" | "labeled" | "empty";

export function PhotoViewer({
  photo,
  stagingId,
  onSelectStaging,
  onClose,
  onDeletePhoto,
  onCancelStaging,
  onRestage,
}: {
  photo: PhotoDTO;
  stagingId?: string;
  onSelectStaging: (id: string) => void;
  onClose: () => void;
  onDeletePhoto: () => Promise<void>;
  onCancelStaging: (id: string) => Promise<void>;
  onRestage: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<View>("staged");
  const [busy, setBusy] = useState(false);
  const st: StagingDTO | undefined = photo.stagings.find((s) => s.id === stagingId) ?? photo.stagings[0];

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => setView("staged"), [st?.id]);

  const hasResult = !!st?.urls.result;
  const afterUrl = view === "labeled" ? st?.urls.watermarked : view === "empty" ? st?.urls.empty : st?.urls.result;
  // The delivered image is the best attempt of the final step (same rule as the pipeline).
  const finalStep = st?.mode === "declutter_only" ? "declutter" : "stage";
  const lastStageAttempt = (st?.attempts ?? [])
    .filter((a) => a.step === finalStep)
    .reduce<StagingDTO["attempts"][number] | undefined>(
      (best, a) => (!best || (a.passed && !best.passed) || (a.passed === best.passed && a.score > best.score) ? a : best),
      undefined,
    );
  const issues = st?.status === "needs_review" ? (lastStageAttempt?.issues ?? []).filter((i) => i.severity !== "minor") : [];

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(72rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-card p-0 shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{st?.roomLabel ?? photo.filename ?? "Photo"}</p>
            <p className="truncate text-xs text-muted">
              {photo.filename} · {photo.width}×{photo.height}
            </p>
          </div>
          <button onClick={() => dialog.current?.close()} className={buttonClass("ghost", "sm")} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[1fr_300px]">
          {/* Image */}
          <div className="bg-subtle p-4">
            {hasResult && afterUrl ? (
              <BeforeAfter
                key={afterUrl}
                before={photo.urls.original}
                after={afterUrl}
                beforeLabel="Original"
                afterLabel={view === "empty" ? "Emptied" : "Staged"}
                aspect={photo.width / photo.height}
              />
            ) : (
              <div className="img-bg relative overflow-hidden rounded-xl" style={{ aspectRatio: String(photo.width / photo.height) }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.urls.original} alt="Original" className="size-full object-cover" />
                {st && (st.status === "queued" || st.status === "processing") && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-ink/50 text-white">
                    <Spinner className="size-8" />
                    <p className="font-medium">{st.progress ?? "Working"}</p>
                    <p className="text-sm text-white/80">Usually 1–3 minutes. You can close this window.</p>
                  </div>
                )}
              </div>
            )}

            {hasResult && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(
                  [
                    ["staged", "Staged"],
                    ["labeled", "With MLS label"],
                    ...(st?.urls.empty ? ([["empty", "Empty room"]] as const) : []),
                  ] as const
                ).map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={cn(
                      "rounded-full px-3 py-1 text-sm",
                      view === v ? "bg-ink text-white" : "bg-card text-ink hover:bg-line",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <aside className="flex flex-col gap-5 border-t border-line p-5 lg:border-l lg:border-t-0">
            {st ? (
              <>
                <div>
                  <div className="flex items-center gap-2">
                    <StatusBadge s={st} />
                    {st.qcScore !== null && <Badge>QC {st.qcScore}/100</Badge>}
                  </div>
                  <p className="mt-2 text-sm">
                    <span className="font-medium">{st.mode === "declutter_only" ? "Emptied room" : st.styleName}</span>
                    {st.roomLabel && <span className="text-muted"> · {st.roomLabel}</span>}
                  </p>
                  {st.notes && <p className="mt-1 text-xs text-muted">“{st.notes}”</p>}
                  {st.error && st.status === "failed" && <p className="mt-2 text-sm text-danger">{st.error}</p>}
                  {st.status === "needs_review" && (
                    <div className="mt-3 rounded-lg bg-warn-50 p-3 text-sm text-warn">
                      <p className="font-medium">Our quality check flagged this result.</p>
                      <p className="mt-1">Look it over before using it{st.refunded ? " — your credit was refunded" : ""}.</p>
                      {issues.length > 0 && (
                        <ul className="mt-2 list-disc space-y-1 pl-4">
                          {issues.slice(0, 4).map((i, n) => (
                            <li key={n}>{i.description}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {st.status === "succeeded" && lastStageAttempt?.summary && (
                    <p className="mt-2 text-xs leading-relaxed text-muted">{lastStageAttempt.summary}</p>
                  )}
                </div>

                {hasResult && (
                  <div className="grid gap-2">
                    <a href={`/api/stagings/${st.id}/download?variant=mls`} className={buttonClass("primary", "md", "w-full")}>
                      Download for MLS
                    </a>
                    <a href={`/api/stagings/${st.id}/download?variant=clean`} className={buttonClass("secondary", "md", "w-full")}>
                      Download without label
                    </a>
                    {st.urls.empty && (
                      <a href={`/api/stagings/${st.id}/download?variant=empty`} className={buttonClass("secondary", "md", "w-full")}>
                        Download empty room
                      </a>
                    )}
                    <p className="text-xs leading-relaxed text-muted">
                      Most MLSs require virtually staged photos to be disclosed. Use the labeled copy for listings.
                    </p>
                  </div>
                )}

                {st.status === "queued" && (
                  <Button
                    variant="secondary"
                    loading={busy}
                    onClick={async () => {
                      setBusy(true);
                      await onCancelStaging(st.id).finally(() => setBusy(false));
                    }}
                  >
                    Cancel & refund
                  </Button>
                )}
              </>
            ) : (
              <p className="text-sm text-muted">This photo hasn&apos;t been staged yet.</p>
            )}

            <Button variant={st ? "secondary" : "primary"} onClick={onRestage}>
              {st ? "Stage again with other settings" : "Select for staging"}
            </Button>

            {photo.stagings.length > 1 && (
              <div>
                <p className="mb-2 text-sm font-medium">Versions</p>
                <div className="grid grid-cols-3 gap-2">
                  {photo.stagings.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => onSelectStaging(s.id)}
                      title={`${s.styleName} · ${s.status}`}
                      className={cn(
                        "img-bg relative aspect-[3/2] overflow-hidden rounded-md ring-offset-1",
                        s.id === st?.id ? "ring-2 ring-brand" : "ring-1 ring-line hover:ring-muted",
                      )}
                    >
                      {s.urls.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.urls.thumb} alt={s.styleName} className="size-full object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-[10px] text-muted">
                          {s.status === "failed" ? "Failed" : "…"}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              className="mt-auto self-start text-sm text-danger hover:underline"
              onClick={async () => {
                if (!confirm("Delete this photo and all its staged versions?")) return;
                await onDeletePhoto();
              }}
            >
              Delete photo
            </button>
          </aside>
        </div>
      </div>
    </dialog>
  );
}
