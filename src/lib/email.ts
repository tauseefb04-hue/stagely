import { env } from "@/env";
import { logger } from "./logger";

/**
 * Sends transactional email through Resend's HTTP API when RESEND_API_KEY is set.
 * Without a key (local dev) the email is logged so links can be copied from the console.
 */
export async function sendEmail(to: string, subject: string, html: string, text: string) {
  const e = env();
  if (!e.RESEND_API_KEY) {
    logger.warn("email.not_configured", { to, subject, text });
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: e.EMAIL_FROM, to, subject, html, text }),
  });
  if (!res.ok) {
    logger.error("email.send_failed", { to, subject, status: res.status, body: await res.text() });
    throw new Error("Failed to send email");
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
