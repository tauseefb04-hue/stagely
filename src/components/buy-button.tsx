"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "./ui";

export function BuyButton({ packId, disabled, featured }: { packId: string; disabled?: boolean; featured?: boolean }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        className="mt-5 w-full"
        variant={featured ? "primary" : "secondary"}
        disabled={disabled}
        loading={loading}
        onClick={async () => {
          setLoading(true);
          setError(null);
          try {
            const { url } = await api<{ url: string }>("/api/billing/checkout", { method: "POST", body: { packId } });
            window.location.href = url;
          } catch (err) {
            setError((err as Error).message);
            setLoading(false);
          }
        }}
      >
        Buy
      </Button>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </>
  );
}
