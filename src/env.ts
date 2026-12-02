import { z } from "zod";

/**
 * Server-side environment. Parsed lazily (on first use) so `next build` can
 * import modules without every secret being present at build time.
 */
const bool = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),

  DATABASE_URL: z.string().min(1).default("postgres://postgres:postgres@localhost:5432/stagely"),

  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Stagely <no-reply@example.com>"),
  SIGNUP_FREE_CREDITS: z.coerce.number().int().min(0).default(3),
  /** Recommended in production (needs RESEND_API_KEY) so free signup credits can't be farmed. */
  REQUIRE_EMAIL_VERIFICATION: bool,

  // Storage
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default(".data/storage"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_ENDPOINT: z.string().url().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool,
  MAX_UPLOAD_MB: z.coerce.number().positive().default(25),

  // AI providers
  IMAGE_PROVIDER: z.enum(["gemini", "openai", "mock"]).optional(),
  VISION_PROVIDER: z.enum(["anthropic", "gemini", "mock"]).optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_IMAGE_MODEL: z.string().default("gemini-3.1-flash-image"),
  GEMINI_IMAGE_SIZE: z.enum(["1K", "2K", "4K"]).default("2K"),
  GEMINI_VISION_MODEL: z.string().default("gemini-3.1-flash"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_IMAGE_MODEL: z.string().default("gpt-image-2"),
  OPENAI_IMAGE_QUALITY: z.enum(["low", "medium", "high", "auto"]).default("high"),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-5"),

  // Agent behaviour
  STAGING_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(6).default(3),
  QC_PASS_SCORE: z.coerce.number().int().min(0).max(100).default(75),
  REFUND_ON_NEEDS_REVIEW: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  MLS_DISCLOSURE_TEXT: z.string().default("Virtually Staged"),
  OUTPUT_MAX_EDGE: z.coerce.number().int().min(1024).max(6000).default(2560),
  MOCK_QC_FAIL_FIRST: bool,

  // Worker
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(3),
  WORKER_POLL_MS: z.coerce.number().int().min(250).default(2000),

  // Billing
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_CURRENCY: z.string().default("usd"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const e = parsed.data;
  if (e.STORAGE_DRIVER === "s3" && (!e.S3_BUCKET || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY)) {
    throw new Error("STORAGE_DRIVER=s3 requires S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY");
  }
  cached = e;
  return e;
}

/** Test helper: forget the cached env so a test can change process.env. */
export function resetEnvCache() {
  cached = undefined;
}

export const isProd = () => env().NODE_ENV === "production";
