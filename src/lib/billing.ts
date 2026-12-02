export interface CreditPack {
  id: string;
  name: string;
  credits: number;
  /** Price in the smallest currency unit (cents). */
  priceCents: number;
  blurb: string;
  featured?: boolean;
}

/**
 * Credit packs sold through Stripe Checkout. One credit = one staged photo
 * (automatic retries included). Prices are created inline at checkout, so no
 * Stripe dashboard setup is needed — just edit this list.
 */
export const CREDIT_PACKS: CreditPack[] = [
  { id: "starter", name: "Starter", credits: 10, priceCents: 2900, blurb: "A listing or two" },
  { id: "pro", name: "Pro", credits: 50, priceCents: 11900, blurb: "For active agents", featured: true },
  { id: "team", name: "Team", credits: 200, priceCents: 39900, blurb: "Brokerages & photographers" },
];

export function getPack(id: string) {
  return CREDIT_PACKS.find((p) => p.id === id);
}

export function formatPrice(cents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}
