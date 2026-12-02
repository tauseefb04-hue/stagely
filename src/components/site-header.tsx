import Link from "next/link";
import { getBalance } from "@/lib/credits";
import { publicConfig } from "@/lib/public-config";
import { getSessionUser } from "@/lib/session";
import { LinkButton, Logo } from "./ui";
import { UserMenu } from "./user-menu";

export async function SiteHeader() {
  const user = await getSessionUser();
  const credits = user ? await getBalance(user.id) : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2.5">
          <Logo />
          <span className="font-display text-xl font-semibold">{publicConfig.appName}</span>
        </Link>
        {user ? (
          <>
            <nav className="hidden items-center gap-1 text-sm sm:flex">
              <Link href="/dashboard" className="rounded-md px-3 py-2 text-muted hover:bg-subtle hover:text-ink">
                Listings
              </Link>
              <Link href="/billing" className="rounded-md px-3 py-2 text-muted hover:bg-subtle hover:text-ink">
                Billing
              </Link>
            </nav>
            <div className="ml-auto flex items-center gap-3">
              <Link
                href="/billing"
                className="rounded-full border border-line bg-card px-3 py-1.5 text-sm font-medium hover:bg-subtle"
                title="Staging credits"
              >
                <span className="tabular-nums">{credits}</span> credit{credits === 1 ? "" : "s"}
              </Link>
              <UserMenu name={user.name} email={user.email} />
            </div>
          </>
        ) : (
          <div className="ml-auto flex items-center gap-2">
            <Link href="/#pricing" className="hidden rounded-md px-3 py-2 text-sm text-muted hover:text-ink sm:block">
              Pricing
            </Link>
            <LinkButton href="/sign-in" variant="ghost">
              Sign in
            </LinkButton>
            <LinkButton href="/sign-up">Start free</LinkButton>
          </div>
        )}
      </div>
    </header>
  );
}
