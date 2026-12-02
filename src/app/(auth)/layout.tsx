import Link from "next/link";
import { Logo } from "@/components/ui";
import { publicConfig } from "@/lib/public-config";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <Link href="/" className="mb-8 flex items-center gap-2.5">
        <Logo />
        <span className="font-display text-2xl font-semibold">{publicConfig.appName}</span>
      </Link>
      <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-6 shadow-sm sm:p-8">{children}</div>
    </div>
  );
}
