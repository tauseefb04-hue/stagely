import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { env } from "@/env";
import { grantCredits } from "./credits";
import { db } from "./db";
import * as schema from "./db/schema";
import { escapeHtml, sendEmail } from "./email";
import { logger } from "./logger";
import { publicConfig } from "./public-config";

function emailLayout(heading: string, body: string, cta: { label: string; url: string }) {
  const url = escapeHtml(cta.url);
  return `<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f6f5f2;padding:32px">
  <table role="presentation" style="max-width:480px;margin:auto;background:#fff;border-radius:12px;padding:32px">
  <tr><td><h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(heading)}</h1>
  <p style="color:#444;line-height:1.5;margin:0 0 24px">${escapeHtml(body)}</p>
  <a href="${url}" style="display:inline-block;background:#1f3d2b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">${escapeHtml(cta.label)}</a>
  <p style="color:#888;font-size:12px;margin-top:24px">If the button doesn't work, paste this link into your browser:<br>${url}</p>
  </td></tr></table></body></html>`;
}

function createAuth() {
  const e = env();
  const google =
    e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET } }
      : {};

  return betterAuth({
    appName: publicConfig.appName,
    baseURL: e.APP_URL,
    secret: e.BETTER_AUTH_SECRET,
    trustedOrigins: [e.APP_URL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: e.REQUIRE_EMAIL_VERIFICATION,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(
          user.email,
          `Reset your ${publicConfig.appName} password`,
          emailLayout("Reset your password", "Click below to choose a new password. This link expires in 1 hour.", {
            label: "Reset password",
            url,
          }),
          `Reset your password: ${url}`,
        );
      },
    },
    emailVerification: {
      sendOnSignUp: e.REQUIRE_EMAIL_VERIFICATION,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail(
          user.email,
          `Confirm your ${publicConfig.appName} account`,
          emailLayout("Confirm your email", "Confirm your email address to start staging listing photos.", {
            label: "Confirm email",
            url,
          }),
          `Confirm your email: ${url}`,
        );
      },
    },
    socialProviders: google,
    user: {
      additionalFields: {
        // Never settable by the client; only changed through lib/credits.ts.
        credits: { type: "number", required: false, input: false, defaultValue: 0 },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 60 * 5 },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            if (e.SIGNUP_FREE_CREDITS > 0) {
              try {
                await grantCredits({
                  userId: user.id,
                  amount: e.SIGNUP_FREE_CREDITS,
                  reason: "signup_bonus",
                  description: "Welcome credits",
                });
              } catch (err) {
                logger.error("auth.signup_bonus_failed", { userId: user.id, err });
              }
            }
          },
        },
      },
    },
    advanced: {
      useSecureCookies: e.APP_URL.startsWith("https://"),
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** Lazily constructed so builds don't need runtime secrets. */
export function auth(): Auth {
  if (!instance) instance = createAuth();
  return instance;
}
