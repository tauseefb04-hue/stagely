import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { RoomAnalysis, StagingAttempt } from "@/staging/types";

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull();

/* ------------------------------------------------------------------ */
/* Better Auth tables                                                  */
/* ------------------------------------------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  /** Cached credit balance. Every change also writes a creditLedger row in the same transaction. */
  credits: integer("credits").default(0).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ------------------------------------------------------------------ */
/* App tables                                                          */
/* ------------------------------------------------------------------ */

export const listing = pgTable(
  "listing",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("listing_user_idx").on(t.userId, t.createdAt)],
);

export const photo = pgTable(
  "photo",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listing.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    filename: text("filename"),
    originalKey: text("original_key").notNull(),
    thumbKey: text("thumb_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("photo_listing_idx").on(t.listingId, t.createdAt)],
);

export const stagingStatus = pgEnum("staging_status", [
  "queued",
  "processing",
  "succeeded",
  "needs_review",
  "failed",
]);

export const stagingMode = pgEnum("staging_mode", ["stage", "declutter_stage", "declutter_only"]);

export const staging = pgTable(
  "staging",
  {
    id: text("id").primaryKey(),
    photoId: text("photo_id")
      .notNull()
      .references(() => photo.id, { onDelete: "cascade" }),
    listingId: text("listing_id")
      .notNull()
      .references(() => listing.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),

    // Request
    mode: stagingMode("mode").notNull(),
    style: text("style").notNull(),
    /** Room type chosen by the user; null means auto-detect. */
    roomType: text("room_type"),
    notes: text("notes"),

    // State
    status: stagingStatus("status").default("queued").notNull(),
    progress: text("progress"),
    error: text("error"),
    detectedRoomType: text("detected_room_type"),
    analysis: jsonb("analysis").$type<RoomAnalysis>(),
    attempts: jsonb("attempts").$type<StagingAttempt[]>().default([]).notNull(),
    qcScore: integer("qc_score"),

    // Outputs
    resultKey: text("result_key"),
    watermarkedKey: text("watermarked_key"),
    emptyKey: text("empty_key"),
    thumbKey: text("thumb_key"),

    // Billing
    creditsCharged: integer("credits_charged").default(0).notNull(),
    refunded: boolean("refunded").default(false).notNull(),

    // Queue bookkeeping
    runCount: integer("run_count").default(0).notNull(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedBy: text("locked_by"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("staging_queue_idx").on(t.status, t.createdAt),
    index("staging_photo_idx").on(t.photoId, t.createdAt),
    index("staging_listing_idx").on(t.listingId),
    index("staging_user_status_idx").on(t.userId, t.status),
  ],
);

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    reason: text("reason", {
      enum: ["signup_bonus", "purchase", "staging", "refund", "adjustment"],
    }).notNull(),
    description: text("description"),
    stagingId: text("staging_id"),
    stripeSessionId: text("stripe_session_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("credit_ledger_user_idx").on(t.userId, t.createdAt),
    // Makes Stripe webhook processing idempotent.
    uniqueIndex("credit_ledger_stripe_session_uq")
      .on(t.stripeSessionId)
      .where(sql`${t.stripeSessionId} is not null`),
  ],
);

export type User = typeof user.$inferSelect;
export type Listing = typeof listing.$inferSelect;
export type Photo = typeof photo.$inferSelect;
export type Staging = typeof staging.$inferSelect;
export type StagingMode = (typeof stagingMode.enumValues)[number];
export type StagingStatus = (typeof stagingStatus.enumValues)[number];
export type CreditLedgerEntry = typeof creditLedger.$inferSelect;
