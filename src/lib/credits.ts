import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "./db";
import { creditLedger, staging, user, type CreditLedgerEntry } from "./db/schema";
import { newId } from "./ids";

export class InsufficientCreditsError extends Error {
  constructor(
    public readonly needed: number,
    public readonly available: number,
  ) {
    super(`Not enough credits: need ${needed}, have ${available}`);
    this.name = "InsufficientCreditsError";
  }
}

type Reason = CreditLedgerEntry["reason"];

export async function getBalance(userId: string, tx: DbOrTx = db): Promise<number> {
  const [row] = await tx.select({ credits: user.credits }).from(user).where(eq(user.id, userId));
  return row?.credits ?? 0;
}

/**
 * Atomically deducts credits. The conditional UPDATE guarantees the balance
 * never goes negative even under concurrent requests.
 */
export async function chargeCredits(
  tx: Tx,
  opts: { userId: string; amount: number; description?: string; stagingId?: string },
): Promise<number> {
  if (opts.amount <= 0) return getBalance(opts.userId, tx);
  const rows = await tx
    .update(user)
    .set({ credits: sql`${user.credits} - ${opts.amount}` })
    .where(and(eq(user.id, opts.userId), gte(user.credits, opts.amount)))
    .returning({ credits: user.credits });
  if (rows.length === 0) {
    throw new InsufficientCreditsError(opts.amount, await getBalance(opts.userId, tx));
  }
  await tx.insert(creditLedger).values({
    id: newId("crd"),
    userId: opts.userId,
    delta: -opts.amount,
    reason: "staging",
    description: opts.description,
    stagingId: opts.stagingId,
  });
  return rows[0]!.credits;
}

/**
 * Adds credits. When `stripeSessionId` is given the grant is idempotent:
 * a second call for the same session is a no-op and returns `false`.
 */
export async function grantCredits(opts: {
  userId: string;
  amount: number;
  reason: Exclude<Reason, "staging">;
  description?: string;
  stagingId?: string;
  stripeSessionId?: string;
  tx?: Tx;
}): Promise<boolean> {
  const run = async (tx: Tx) => {
    const inserted = await tx
      .insert(creditLedger)
      .values({
        id: newId("crd"),
        userId: opts.userId,
        delta: opts.amount,
        reason: opts.reason,
        description: opts.description,
        stagingId: opts.stagingId,
        stripeSessionId: opts.stripeSessionId,
      })
      .onConflictDoNothing()
      .returning({ id: creditLedger.id });
    if (inserted.length === 0) return false;
    await tx
      .update(user)
      .set({ credits: sql`${user.credits} + ${opts.amount}` })
      .where(eq(user.id, opts.userId));
    return true;
  };
  return opts.tx ? run(opts.tx) : db.transaction(run);
}

/** Refunds a staging job's credits exactly once (guarded by the `refunded` flag). */
export async function refundStaging(stagingId: string, description = "Refund"): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(staging)
      .set({ refunded: true })
      .where(and(eq(staging.id, stagingId), eq(staging.refunded, false), gte(staging.creditsCharged, 1)))
      .returning({ userId: staging.userId, credits: staging.creditsCharged });
    if (!row) return false;
    await grantCredits({ tx, userId: row.userId, amount: row.credits, reason: "refund", description, stagingId });
    return true;
  });
}

export async function listLedger(userId: string, limit = 50) {
  return db
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId))
    .orderBy(desc(creditLedger.createdAt))
    .limit(limit);
}
