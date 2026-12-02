import { notFound } from "next/navigation";
import { ListingWorkspace } from "@/components/listing/workspace";
import { SiteHeader } from "@/components/site-header";
import { getBalance } from "@/lib/credits";
import { HttpError } from "@/lib/http";
import { getListingDetail } from "@/lib/listings";
import { requirePageUser } from "@/lib/session";
import { billingEnabled } from "@/lib/stripe";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: "Listing" };

export default async function ListingPage({ params }: Props) {
  const { id } = await params;
  const user = await requirePageUser(`/listings/${id}`);
  let detail;
  try {
    detail = await getListingDetail(user.id, id);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) notFound();
    throw err;
  }
  const credits = await getBalance(user.id);

  return (
    <>
      <SiteHeader />
      <ListingWorkspace initial={detail} initialCredits={credits} billingEnabled={billingEnabled()} />
    </>
  );
}
