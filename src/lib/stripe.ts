import Stripe from "stripe";
import { env } from "@/env";
import { HttpError } from "./http";

let client: Stripe | undefined;

export function stripe(): Stripe {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) throw new HttpError(503, "Billing isn't configured yet.", "billing_disabled");
  client ??= new Stripe(key, { appInfo: { name: "stagely" }, maxNetworkRetries: 2 });
  return client;
}

export const billingEnabled = () => !!env().STRIPE_SECRET_KEY;
