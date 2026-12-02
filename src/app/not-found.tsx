import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <p className="font-display text-6xl font-semibold">404</p>
      <p className="mt-2 text-muted">We couldn&apos;t find that page.</p>
      <LinkButton href="/dashboard" className="mt-6">
        Back to listings
      </LinkButton>
    </main>
  );
}
