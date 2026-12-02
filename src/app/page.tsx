import { BeforeAfter } from "@/components/before-after";
import { emptyRoomSvg, stagedRoomSvg } from "@/components/room-illustration";
import { SiteHeader } from "@/components/site-header";
import { Card, LinkButton } from "@/components/ui";
import { CREDIT_PACKS, formatPrice } from "@/lib/billing";
import { publicConfig } from "@/lib/public-config";
import { STYLES } from "@/staging/styles";
import { env } from "@/env";

export const dynamic = "force-dynamic";

const steps = [
  { t: "Upload", d: "Drop in empty or lived-in listing photos — a whole shoot at once." },
  { t: "Pick a style", d: "Ten designer presets. Room type is detected for you, or set it yourself." },
  { t: "AI stages & self-checks", d: "Every result is compared against your original. If a window, wall or floor changed, it's redone." },
  { t: "Download MLS-ready", d: "Get a labeled “Virtually Staged” copy for the MLS, plus an unlabeled one." },
];

const features = [
  {
    t: "Architecture guardrails",
    d: "A reviewer model checks each image for moved windows, new doorways, changed flooring or a shifted camera — and retries automatically.",
  },
  { t: "Declutter first", d: "Remove the seller's furniture and clutter, then restage — or just deliver the empty room." },
  { t: "Disclosure built in", d: "A clean “Virtually Staged” label on every MLS copy, sized to survive syndication." },
  { t: "Realistic, not rendered", d: "Furniture sized to the room, lit by its windows, with walkways and doors kept clear." },
  { t: "Batch friendly", d: "Stage a whole listing in one go and track every photo's progress live." },
  { t: "Fair credits", d: "One credit per photo, retries included. If a photo fails or doesn't pass QC, the credit comes back." },
];

const faqs = [
  {
    q: "Is virtual staging allowed on the MLS?",
    a: "Most MLSs allow virtually staged photos as long as they're clearly disclosed and don't misrepresent the property. That's why we only change furniture and decor, verify the architecture is untouched, and label every MLS copy. Check your local MLS rules for specifics — many also ask you to include an unstaged photo.",
  },
  { q: "How long does it take?", a: "Usually 1–3 minutes per photo, including automatic quality checks. Photos in a batch are processed in parallel." },
  {
    q: "What photos work best?",
    a: "Well-lit, level, wide shots of a room in JPG, PNG or WebP. Very dark, blurry or extremely close-up shots are harder to stage convincingly.",
  },
  { q: "Do credits expire?", a: "No. Buy a pack when you need it; credits stay on your account." },
];

export default function Home() {
  const free = env().SIGNUP_FREE_CREDITS;
  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:pt-20">
          <div>
            <p className="mb-4 inline-flex rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted">
              AI virtual staging for real estate agents
            </p>
            <h1 className="font-display text-4xl font-semibold leading-[1.1] sm:text-5xl lg:text-6xl">
              Stage any listing photo in minutes.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
              Upload empty or cluttered rooms. {publicConfig.appName} plans a layout, furnishes the room in your chosen
              style, checks that nothing structural changed, and hands back MLS-ready photos with the disclosure label
              already on.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/sign-up" size="lg">
                {free > 0 ? `Stage ${free} photo${free === 1 ? "" : "s"} free` : "Get started"}
              </LinkButton>
              <LinkButton href="#pricing" size="lg" variant="secondary">
                See pricing
              </LinkButton>
            </div>
            <p className="mt-3 text-sm text-muted">No card required. About {formatPrice(CREDIT_PACKS[1]!.priceCents / CREDIT_PACKS[1]!.credits)} per photo after that.</p>
          </div>
          <div>
            <BeforeAfter before={emptyRoomSvg} after={stagedRoomSvg} aspect={1.5} className="shadow-xl ring-1 ring-line" />
            <p className="mt-2 text-center text-xs text-muted">Drag to compare · illustration</p>
          </div>
        </section>

        <section className="border-y border-line bg-card">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
            <h2 className="font-display text-3xl font-semibold">How it works</h2>
            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={s.t}>
                  <span className="flex size-8 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white">
                    {i + 1}
                  </span>
                  <h3 className="mt-3 font-semibold">{s.t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-semibold">Built for listings, not mood boards</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <Card key={f.t} className="p-5">
                <h3 className="font-semibold">{f.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.d}</p>
              </Card>
            ))}
          </div>

          <h3 className="mt-14 font-semibold">Ten styles to match the home and the buyer</h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {STYLES.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-2 rounded-full border border-line bg-card py-1.5 pl-1.5 pr-3 text-sm">
                <span className="flex overflow-hidden rounded-full">
                  {s.swatches.map((c) => (
                    <span key={c} className="size-4" style={{ background: c }} />
                  ))}
                </span>
                {s.name}
              </span>
            ))}
          </div>
        </section>

        <section id="pricing" className="border-y border-line bg-card">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
            <h2 className="font-display text-3xl font-semibold">Simple, per-photo pricing</h2>
            <p className="mt-2 text-muted">One credit stages one photo — automatic retries included. Credits never expire.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {CREDIT_PACKS.map((p) => (
                <Card key={p.id} className={p.featured ? "border-brand p-6 ring-1 ring-brand" : "p-6"}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{p.name}</h3>
                    {p.featured && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">Popular</span>}
                  </div>
                  <p className="mt-4 font-display text-4xl font-semibold">{formatPrice(p.priceCents)}</p>
                  <p className="mt-1 text-sm text-muted">
                    {p.credits} photos · {formatPrice(Math.round(p.priceCents / p.credits))} each
                  </p>
                  <p className="mt-4 text-sm text-muted">{p.blurb}</p>
                  <LinkButton href="/sign-up" variant={p.featured ? "primary" : "secondary"} className="mt-6 w-full">
                    Get started
                  </LinkButton>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-semibold">Questions</h2>
          <div className="mt-6 divide-y divide-line border-y border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
                  {f.q}
                  <span className="text-muted transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} {publicConfig.appName}</p>
          <p>
            Questions? <a className="underline" href={`mailto:${publicConfig.supportEmail}`}>{publicConfig.supportEmail}</a>
          </p>
        </div>
      </footer>
    </>
  );
}
