"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { Alert, Button, Input, Label } from "./ui";

export function NewListingButton() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title")).trim();
    setLoading(true);
    setError(null);
    try {
      const { listing } = await api<{ listing: { id: string } }>("/api/listings", { method: "POST", body: { title } });
      router.push(`/listings/${listing.id}`);
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
        New listing
      </Button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 shadow-xl backdrop:bg-black/40"
      >
        <form onSubmit={onSubmit} className="p-6">
          <h2 className="font-display text-xl font-semibold">New listing</h2>
          <p className="mt-1 text-sm text-muted">Use the property address so it&apos;s easy to find later.</p>
          <div className="mt-5">
            <Label htmlFor="title">Listing name</Label>
            <Input id="title" name="title" placeholder="e.g. 42 Maple Ave, Unit 3" required maxLength={200} autoFocus />
          </div>
          {error && (
            <div className="mt-4">
              <Alert>{error}</Alert>
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={loading}>
              Create listing
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
