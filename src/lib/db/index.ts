import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/env";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;
/** A transaction handle or the root db — both expose the same query API. */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type DbOrTx = DB | Tx;

declare global {
  // Reuse the pool across hot reloads in development.
  var __stagelyDb: { db: DB; client: postgres.Sql } | undefined;
}

function create() {
  const client = postgres(env().DATABASE_URL, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idle_timeout: 30,
    connect_timeout: 15,
    // Supabase/PgBouncer transaction pooling doesn't support prepared statements.
    prepare: process.env.DATABASE_DISABLE_PREPARE === "true" ? false : true,
  });
  const db = drizzle(client, { schema, casing: "snake_case" });
  return { db, client };
}

function instance() {
  if (!globalThis.__stagelyDb) globalThis.__stagelyDb = create();
  return globalThis.__stagelyDb;
}

/**
 * Lazily-initialised Drizzle client. Exported as a Proxy so importing this
 * module never opens a connection (important during `next build`).
 */
export const db: DB = new Proxy({} as DB, {
  get(_target, prop, receiver) {
    const real = instance().db as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(real, prop, receiver);
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

export async function closeDb() {
  if (globalThis.__stagelyDb) {
    await globalThis.__stagelyDb.client.end({ timeout: 5 });
    globalThis.__stagelyDb = undefined;
  }
}

export { schema };
