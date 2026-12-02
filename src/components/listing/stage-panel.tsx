"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError } from "@/lib/api-client";
import { ROOM_LABELS, ROOM_TYPES, STYLES, type RoomType } from "@/staging/styles";
import { Alert, Button, Card, Label, Select, Textarea, cn } from "../ui";

export interface StageOptions {
  mode: "stage" | "declutter_stage" | "declutter_only";
  style: string;
  roomType: RoomType | "auto";
  notes?: string;
}

const MODES: { id: StageOptions["mode"]; title: string; desc: string }[] = [
  { id: "stage", title: "Stage", desc: "Furnish an empty room" },
  { id: "declutter_stage", title: "Replace furniture", desc: "Clear what's there, then stage" },
  { id: "declutter_only", title: "Empty the room", desc: "Remove furniture & clutter only" },
];

export function StagePanel({
  selectedCount,
  credits,
  billingEnabled,
  onStage,
}: {
  selectedCount: number;
  credits: number;
  billingEnabled: boolean;
  onStage: (opts: StageOptions) => Promise<void>;
}) {
  const [mode, setMode] = useState<StageOptions["mode"]>("stage");
  const [style, setStyle] = useState(STYLES[0]!.id);
  const [roomType, setRoomType] = useState<StageOptions["roomType"]>("auto");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; credits?: boolean } | null>(null);

  const short = selectedCount > credits;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onStage({ mode, style, roomType, notes: notes.trim() || undefined });
      setNotes("");
    } catch (err) {
      setError({ message: (err as Error).message, credits: err instanceof ApiError && err.code === "insufficient_credits" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5 lg:sticky lg:top-24">
      <h2 className="font-display text-xl font-semibold">Stage photos</h2>
      <p className="mt-1 text-sm text-muted">Select photos on the left, choose how to stage them, and go.</p>

      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-medium">What to do</legend>
        <div className="grid gap-2">
          {MODES.map((m) => (
            <label
              key={m.id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                mode === m.id ? "border-brand bg-brand-50" : "border-line hover:bg-subtle",
              )}
            >
              <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="mt-1 accent-[#1f3d2b]" />
              <span>
                <span className="block text-sm font-medium">{m.title}</span>
                <span className="block text-xs text-muted">{m.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {mode !== "declutter_only" && (
        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-medium">Style</legend>
          <div className="grid grid-cols-2 gap-2">
            {STYLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStyle(s.id)}
                aria-pressed={style === s.id}
                title={s.blurb}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors",
                  style === s.id ? "border-brand bg-brand-50 font-medium" : "border-line hover:bg-subtle",
                )}
              >
                <span className="flex shrink-0 overflow-hidden rounded-full ring-1 ring-black/5">
                  {s.swatches.map((c) => (
                    <span key={c} className="h-4 w-2.5" style={{ background: c }} />
                  ))}
                </span>
                <span className="truncate">{s.name}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-5">
        <Label htmlFor="roomType">Room type</Label>
        <Select id="roomType" value={roomType} onChange={(e) => setRoomType(e.target.value as StageOptions["roomType"])}>
          <option value="auto">Detect automatically</option>
          {ROOM_TYPES.map((r) => (
            <option key={r} value={r}>
              {ROOM_LABELS[r]}
            </option>
          ))}
        </Select>
      </div>

      {mode !== "declutter_only" && (
        <div className="mt-5">
          <Label htmlFor="notes">
            Instructions <span className="font-normal text-muted">(optional)</span>
          </Label>
          <Textarea
            id="notes"
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Add a home office nook by the window"
          />
        </div>
      )}

      <div className="mt-6 rounded-lg bg-subtle px-3 py-2.5 text-sm">
        <div className="flex justify-between">
          <span className="text-muted">Photos selected</span>
          <span className="font-medium tabular-nums">{selectedCount}</span>
        </div>
        <div className="mt-1 flex justify-between">
          <span className="text-muted">Credits used</span>
          <span className="font-medium tabular-nums">
            {selectedCount} of {credits}
          </span>
        </div>
      </div>

      {error && (
        <div className="mt-4">
          <Alert>
            {error.message}
            {error.credits && billingEnabled && (
              <>
                {" "}
                <Link href="/billing" className="font-medium underline">
                  Buy credits
                </Link>
              </>
            )}
          </Alert>
        </div>
      )}

      <Button className="mt-4 w-full" size="lg" disabled={selectedCount === 0 || short} loading={busy} onClick={submit}>
        {selectedCount === 0
          ? "Select photos to stage"
          : `${mode === "declutter_only" ? "Empty" : "Stage"} ${selectedCount} photo${selectedCount === 1 ? "" : "s"}`}
      </Button>
      {short && (
        <p className="mt-2 text-center text-sm text-muted">
          You need {selectedCount - credits} more credit{selectedCount - credits === 1 ? "" : "s"}.{" "}
          {billingEnabled && (
            <Link href="/billing" className="font-medium text-ink underline">
              Buy credits
            </Link>
          )}
        </p>
      )}
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Every result is checked against your original. Photos that fail or don&apos;t pass the check are refunded
        automatically. MLS downloads include a “Virtually Staged” label.
      </p>
    </Card>
  );
}
