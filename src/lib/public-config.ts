/** Values safe to ship to the browser. Must be NEXT_PUBLIC_* to be inlined at build time. */
export const publicConfig = {
  appName: process.env.NEXT_PUBLIC_APP_NAME || "Stagely",
  googleAuthEnabled: process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@example.com",
};
