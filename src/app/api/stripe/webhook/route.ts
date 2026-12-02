import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { env } from "@/env";
import { getPack } from "@/lib/billing";
import { grantCredits } from "@/lib/credits";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const log = logger.child({ route: "stripe.webhook" });

/**
 * Stripe webhook. Subscribe to:
 *   checkout.session.completed
 *   checkout.session.async_payment_succeeded
 * Credits are granted idempotently (unique index on stripe_session_id), so
 * Stripe's retries and duplicate deliveries are harmless.
 */
export async function POST(req: Request) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(payload, signature, secret);
  } catch (err) {
    log.warn("invalid_signature", { err });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status !== "paid") {
          log.info("session_not_paid_yet", { sessionId: session.id, status: session.payment_status });
          break;
        }
        await fulfill(session);
        break;
      }
      default:
        break;
    }
  } catch (err) {
    log.error("handler_failed", { eventId: event.id, type: event.type, err });
    // Non-2xx makes Stripe retry later.
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

async function fulfill(session: Stripe.Checkout.Session) {
  const userId = session.metadata?.userId ?? session.client_reference_id;
  const pack = session.metadata?.packId ? getPack(session.metadata.packId) : undefined;
  const credits = pack?.credits ?? Number(session.metadata?.credits);
  if (!userId || !Number.isInteger(credits) || credits <= 0) {
    log.error("fulfill_bad_metadata", { sessionId: session.id, metadata: session.metadata });
    return;
  }
  const granted = await grantCredits({
    userId,
    amount: credits,
    reason: "purchase",
    description: `${pack?.name ?? "Credit"} pack`,
    stripeSessionId: session.id,
  });
  log.info(granted ? "credits_granted" : "already_fulfilled", { sessionId: session.id, userId, credits });
}
