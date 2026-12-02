# Stagely — AI virtual staging for real estate agents

Agents upload listing photos, pick a style, and get back staged rooms that are
MLS-ready: architecture untouched, a “Virtually Staged” label on the MLS copy,
and an automatic quality check on every image.

```
Upload ─► Analyze room ─► (Declutter ⟲ QC) ─► Stage ⟲ QC ─► Label + deliver
          Claude          Gemini image       Gemini image   sharp
```

## How the staging agent works

Each photo is a job in a Postgres-backed queue, processed by `npm run worker`:

1. **Analyze** (vision model, Claude by default). Detects the room type and whether it's
   empty or furnished. Lists every fixed element that must not change (for example,
   "two double-hung windows on the back wall" or "doorway on the right"). Notes the
   camera angle and lighting, and writes a concrete furniture layout for the chosen style.
2. **Declutter** (optional; image model, Gemini 3.1 Flash Image by default). Removes the
   existing furniture and clutter and rebuilds the floor and walls behind them.
3. **Stage** (image model). Furnishes the room using the layout plan, the style preset
   and strict preservation rules built from step 1.
4. **Quality check** (vision model). Compares every edit with the **original** photo and
   flags added or moved windows and doors, changed flooring, a shifted camera, wrong
   furniture scale, blocked doorways, artifacts and so on. A failed check is retried
   with the reviewer's issues fed back into the prompt (up to `STAGING_MAX_ATTEMPTS`).
   If nothing passes, the best attempt is delivered as **"Check result"** and the
   credit is refunded.
5. **Deliver.** The result is fitted back to the original aspect ratio. The app saves an
   unlabeled copy, an MLS copy with a disclosure label, a thumbnail and, when
   decluttered, the empty room.

Code map: `src/staging/pipeline.ts` (the agent loop), `src/staging/prompts.ts`
(all prompts), `src/staging/styles.ts` (10 style presets and room furnishing
guides), `src/staging/providers/*` (Gemini, OpenAI, Claude, plus mocks).

## Stack

- **Next.js 16** (App Router) + TypeScript + Tailwind v4
- **Postgres** + Drizzle ORM (also used as the job queue: `FOR UPDATE SKIP LOCKED`, per-user fairness, crash recovery)
- **Better Auth**: email/password, optional Google, password reset, optional email verification (Resend)
- **Storage**: local disk (dev) or any S3-compatible bucket (R2, S3, B2, MinIO). Browsers upload directly with pre-signed URLs.
- **Stripe Checkout**: credit packs with an idempotent webhook
- **sharp**: EXIF rotation, metadata/GPS stripping, resizing, disclosure label

## Quick start (local)

### One command, no Docker (macOS or Linux)

```bash
bash start-local.sh
```

This runs the whole stack in the foreground and opens http://localhost:3000.
It needs nothing preinstalled and no admin password:

- If Node 20.12+ isn't on your PATH, it downloads a private copy of Node 22 into
  `.tools/`, checksum-verified against nodejs.org.
- It runs a private Postgres 16 from `.local/` on port 54329, so it won't clash
  with a Postgres you already run.
- It creates `.env` from `.env.example` with a fresh `BETTER_AUTH_SECRET`, then
  installs dependencies, runs migrations, builds, and starts the web app and the worker.
- It uses mock AI unless `.env` has keys. It picks the next free port if 3000 is busy.

Press Ctrl+C to stop everything. The next start takes a few seconds. It only
rebuilds after code changes. Flags: `--dev` (hot reload), `--reset` (wipe the
local database and photos), `--no-open`. Logs are in `.local/logs/`.

### With Docker for Postgres

Requirements: Node 20.9+ and Docker.

```bash
npm install
cp .env.example .env
# Set BETTER_AUTH_SECRET:  openssl rand -base64 32
docker compose up -d db
npm run db:migrate
npm run dev          # web on http://localhost:3000
npm run dev:worker   # in a second terminal
```

With no AI keys, the app runs in **mock mode**: the worker draws placeholder
furniture so you can click through the whole flow for free. Add keys to `.env`
for real staging:

```bash
GEMINI_API_KEY=...        # image editing (https://aistudio.google.com/apikey)
ANTHROPIC_API_KEY=...     # room analysis + quality review (https://console.anthropic.com)
```

Only have a Google key? It covers both. Vision falls back to Gemini
automatically, or you can set `VISION_PROVIDER=gemini`. Prefer OpenAI for
images? Set `OPENAI_API_KEY` and `IMAGE_PROVIDER=openai`.

Run the tests with `npm test`, and check types with `npm run typecheck`.

## Deploying

### Option A: one server with Docker Compose (simplest)

On any VPS (for example Hetzner, DigitalOcean or Lightsail) with Docker:

```bash
cp .env.example .env   # set APP_URL=https://yourdomain.com, secrets, keys
docker compose up -d --build
```

This runs Postgres, migrations, the web app on :3000 and the worker. Put
Caddy or nginx in front for HTTPS. Uploads live in a Docker volume, or set
`STORAGE_DRIVER=s3` to use a bucket.

### Option B: managed services

| Piece     | Suggested                                  | Notes |
|-----------|--------------------------------------------|-------|
| Web       | Vercel, Render, Railway or Fly             | `npm run build` and `npm start` |
| Worker    | Railway, Render (background worker) or Fly | `npm run worker`. Long-running, so it **can't** run on Vercel |
| Database  | Neon, Supabase or RDS                      | Run `npm run db:migrate` on each deploy |
| Storage   | Cloudflare R2 (no egress fees) or S3       | `STORAGE_DRIVER=s3` is **required** when web and worker are on different machines |

**Bucket CORS** (needed for direct browser uploads). Replace the origin:

```json
[{ "AllowedOrigins": ["https://yourdomain.com"], "AllowedMethods": ["PUT", "GET"],
   "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
```

Keep the bucket **private**. The app hands out short-lived signed URLs.

### Stripe

1. Set `STRIPE_SECRET_KEY`.
2. Add a webhook endpoint at `https://yourdomain.com/api/stripe/webhook` with the events
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`, then set
   `STRIPE_WEBHOOK_SECRET`.
3. Local testing: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

Packs and prices are defined in `src/lib/billing.ts`, with no Stripe dashboard setup
needed. Credits are granted exactly once per Checkout session, even if Stripe
retries the webhook.

### Google sign-in (optional)

Create an OAuth client in Google Cloud and add the redirect URI
`{APP_URL}/api/auth/callback/google`. Then set `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` and `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`, and rebuild,
because `NEXT_PUBLIC_*` values are baked in at build time.

## Production checklist

- [ ] `APP_URL` is your https URL, and `BETTER_AUTH_SECRET` is long and random
- [ ] `RESEND_API_KEY` + `EMAIL_FROM` (password resets), `REQUIRE_EMAIL_VERIFICATION=true` (stops free-credit farming)
- [ ] `STORAGE_DRIVER=s3` with a private bucket and CORS
- [ ] Stripe live keys and webhook
- [ ] AI keys with spend limits set in each provider's console
- [ ] At least one worker running. Scale with `WORKER_CONCURRENCY` or more worker processes (they coordinate through Postgres)
- [ ] Database backups turned on
- [ ] Review the disclosure text (`MLS_DISCLOSURE_TEXT`) against your target MLS rules

## Cost per photo (estimates, September 2026 list prices)

| Step | Model | Approximate cost |
|------|-------|------------------|
| Stage, 2K output | Gemini 3.1 Flash Image | ~$0.10 per attempt |
| Analysis + each QC review | Claude Sonnet 5 | ~$0.01 each |

A typical photo takes 1–2 attempts, which comes to about **$0.12–0.25**. The worst
case (declutter + stage, 3 attempts each) is about $0.70. The default packs sell
credits at $2.00–2.90 each. Tune the prices in `src/lib/billing.ts`.

## Configuration reference

See `.env.example`. Every variable is documented there. The main agent settings:

| Variable | Default | What it does |
|----------|---------|--------------|
| `STAGING_MAX_ATTEMPTS` | 3 | Edit + review cycles per step before giving up |
| `QC_PASS_SCORE` | 75 | Minimum reviewer score to pass (critical issues always fail) |
| `REFUND_ON_NEEDS_REVIEW` | true | Refund the credit when no attempt passes QC |
| `MLS_DISCLOSURE_TEXT` | Virtually Staged | Label text on MLS copies |
| `OUTPUT_MAX_EDGE` | 2560 | Long edge of delivered images, in pixels |
| `GEMINI_IMAGE_SIZE` | 2K | 1K / 2K / 4K generation size |

## Project layout

```
src/
  app/                 pages + API routes (auth, uploads, listings, stagings, billing, webhook)
  components/          UI (listing workspace, before/after slider, stage panel…)
  lib/                 db, auth, credits, storage, images, http helpers
  staging/             the agent: pipeline, prompts, styles, providers, watermark
  worker/              queue (claim / heartbeat / recovery) + worker entrypoint
drizzle/               SQL migrations
tests/                 vitest: pipeline, prompts, images, storage
```

## Notes and limits

- HEIC (iPhone) uploads aren't supported. Agents need to export as JPG. Most listing photographers already deliver JPGs.
- Output resolution is limited by the image model (2K by default). Set `GEMINI_IMAGE_SIZE=4K` for sharper output at about 1.5× the cost.
- The initial migration in `drizzle/` was written by hand, because drizzle-kit couldn't run where this was built. It's tested against Postgres 16, but it has no drizzle-kit snapshot. **Before your first production deploy**, run `rm -rf drizzle && npm run db:generate` and commit the result. That gives drizzle-kit a baseline for future schema changes; reset any local database with `docker compose down -v`.
