import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/env";
import { CREDIT_PACKS, getPack } from "@/lib/billing";
import { HttpError, readJson, route } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { stripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** Creates a Stripe Checkout session for a credit pack and returns its URL. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const { packId } = z
    .object({ packId: z.enum(CREDIT_PACKS.map((p) => p.id) as [string, ...string[]]) })
    .parse(await readJson(req));
  const pack = getPack(packId);
  if (!pack) throw new HttpError(400, "Unknown pack");
  const e = env();

  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    client_reference_id: user.id,
    customer_email: user.email,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: e.STRIPE_CURRENCY,
          unit_amount: pack.priceCents,
          product_data: {
            name: `${pack.name} — ${pack.credits} staging credits`,
            description: "One credit stages one photo. Credits never expire.",
          },
        },
      },
    ],
    metadata: { userId: user.id, packId: pack.id, credits: String(pack.credits) },
    payment_intent_data: { metadata: { userId: user.id, packId: pack.id } },
    allow_promotion_codes: true,
    success_url: `${e.APP_URL}/billing?status=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${e.APP_URL}/billing?status=cancelled`,
  });

  if (!session.url) throw new HttpError(502, "Stripe didn't return a checkout URL");
  return NextResponse.json({ url: session.url });
});
