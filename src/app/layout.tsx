import type { Metadata, Viewport } from "next";
import { publicConfig } from "@/lib/public-config";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: `${publicConfig.appName} — AI virtual staging for real estate`,
    template: `%s · ${publicConfig.appName}`,
  },
  description:
    "Turn empty or cluttered listing photos into beautifully staged rooms in minutes. MLS-ready, with automatic quality checks and disclosure labels.",
};

export const viewport: Viewport = {
  themeColor: "#1f3d2b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
