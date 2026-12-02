import { SiteHeader } from "@/components/site-header";
import { BuyButton } from "@/components/buy-button";
import { Alert, Card } from "@/components/ui";
import { CREDIT_PACKS, formatPrice } from "@/lib/billing";
import { getBalance, listLedger } from "@/lib/credits";
import { requirePageUser } from "@/lib/session";
import { billingEnabled } from "@/lib/stripe";

export const metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

const REASON_LABEL: Record<string, string> = {
  signup_bonus: "Welcome credits",
  purchase: "Purchase",
  staging: "Staging",
  refund: "Refund",
  adjustment: "Adjustment",
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requirePageUser("/billing");
  const { status } = await searchParams;
  const [credits, ledger] = await Promise.all([getBalance(user.id), listLedger(user.id, 100)]);
  const enabled = billingEnabled();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-3xl font-semibold">Billing & credits</h1>

        {status === "success" && (
          <div className="mt-6">
            <Alert tone="ok">Payment received — thank you! Your credits will appear within a few seconds (refresh if needed).</Alert>
          </div>
        )}
        {status === "cancelled" && (
          <div className="mt-6">
            <Alert tone="neutral">Checkout cancelled. You weren&apos;t charged.</Alert>
          </div>
        )}

        <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <p className="text-sm text-muted">Available credits</p>
            <p className="font-display text-5xl font-semibold tabular-nums">{credits}</p>
          </div>
          <p className="max-w-sm text-sm text-muted">
            One credit stages one photo, including automatic retries. Failed photos and results that don&apos;t pass
            our quality check are refunded automatically.
          </p>
        </Card>

        <h2 className="mt-10 text-lg font-semibold">Buy credits</h2>
        {!enabled && (
          <div className="mt-3">
            <Alert tone="warn">Payments aren&apos;t set up on this server yet (STRIPE_SECRET_KEY is missing).</Alert>
          </div>
        )}
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {CREDIT_PACKS.map((p) => (
            <Card key={p.id} className={p.featured ? "border-brand p-5 ring-1 ring-brand" : "p-5"}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{p.name}</h3>
                {p.featured && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">Best value for agents</span>}
              </div>
              <p className="mt-3 font-display text-3xl font-semibold">{formatPrice(p.priceCents)}</p>
              <p className="text-sm text-muted">
                {p.credits} credits · {formatPrice(Math.round(p.priceCents / p.credits))} per photo
              </p>
              <BuyButton packId={p.id} disabled={!enabled} featured={p.featured} />
            </Card>
          ))}
        </div>

        <h2 className="mt-10 text-lg font-semibold">History</h2>
        <Card className="mt-4 overflow-x-auto">
          {ledger.length === 0 ? (
            <p className="p-5 text-sm text-muted">No activity yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Details</th>
                  <th className="px-5 py-3 text-right font-medium">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ledger.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap px-5 py-3 text-muted">
                      {e.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                    <td className="px-5 py-3">{REASON_LABEL[e.reason] ?? e.reason}</td>
                    <td className="px-5 py-3 text-muted">{e.description}</td>
                    <td className={`px-5 py-3 text-right font-medium tabular-nums ${e.delta > 0 ? "text-ok" : ""}`}>
                      {e.delta > 0 ? `+${e.delta}` : e.delta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </main>
    </>
  );
}
