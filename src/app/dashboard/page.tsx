import Link from "next/link";
import { NewListingButton } from "@/components/new-listing";
import { SiteHeader } from "@/components/site-header";
import { Badge, Card } from "@/components/ui";
import { listListings } from "@/lib/listings";
import { requirePageUser } from "@/lib/session";

export const metadata = { title: "Listings" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  const listings = await listListings(user.id);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold">Listings</h1>
            <p className="mt-1 text-sm text-muted">Group photos by property. Each listing keeps its originals and every staged version.</p>
          </div>
          <NewListingButton />
        </div>

        {listings.length === 0 ? (
          <Card className="mt-10 flex flex-col items-center px-6 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" strokeLinejoin="round" />
              </svg>
            </div>
            <h2 className="mt-4 text-lg font-semibold">Start with your first listing</h2>
            <p className="mt-1 max-w-sm text-sm text-muted">
              Name it after the property address, upload the room photos, and stage them in any style.
            </p>
            <div className="mt-6">
              <NewListingButton />
            </div>
          </Card>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((l) => (
              <Link key={l.id} href={`/listings/${l.id}`} className="group">
                <Card className="overflow-hidden transition-shadow group-hover:shadow-md">
                  <div className="img-bg aspect-[3/2] overflow-hidden">
                    {l.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={l.coverUrl} alt="" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-sm text-muted">No photos yet</div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold">{l.title}</h2>
                      <p className="text-sm text-muted">
                        {l.photoCount} photo{l.photoCount === 1 ? "" : "s"} · {l.stagedCount} staged
                      </p>
                    </div>
                    {l.activeCount > 0 && <Badge tone="brand">{l.activeCount} in progress</Badge>}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
