import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, CalendarCheck2, CheckCircle2, CircleHelp, Compass, MessageSquare, Menu, Search, ShieldCheck, Star, Users, XCircle } from "lucide-react";
import { brand } from "@/config/brand";
import { Wordmark } from "@/components/brand/brand-mark";

export const metadata: Metadata = {
  title: `${brand.name} — ${brand.tagline}`,
  description: brand.oneLiner,
};

// Shown only when a real inbox is configured (the brand placeholder address doesn't receive mail).
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_FEEDBACK_EMAIL?.trim() || null;

const NAV = [
  { href: "#product", label: "Product" },
  { href: "#agents", label: "For agents" },
  { href: "#buyers", label: "Buyers" },
  { href: "/pricing", label: "Pricing" },
  { href: "/try", label: "Try as an agent" },
];

const STEPS = [
  { Icon: Search, title: "Say what matters", body: "Must-haves, nice-to-haves and deal-breakers — down to which floor the primary bedroom is on." },
  { Icon: ShieldCheck, title: "See what's confirmed", body: "Homes that verifiably fit are kept apart from homes where a detail is still unknown. Nothing unknown is shown as a pass." },
  { Icon: Users, title: "Decide together", body: "Buyer and agent share one workspace: add homes, rate them, discuss each one and request tours — no more emailing links." },
];

const FAQ = [
  {
    q: "Do I have to care about Vastu to use it?",
    a: "No. Vastu facing tools are optional and stay hidden unless you turn them on. Matching, verification and the shared workspace work the same either way.",
  },
  {
    q: "Where do listings come from?",
    a: "From a licensed data source connected by your agent or brokerage. Until one is connected, the app runs on clearly labelled fictional sample homes.",
  },
  {
    q: "What does “needs verification” mean?",
    a: "Nothing rules the home out, but at least one of your requirements isn't confirmed by a reliable source yet. You see exactly which one and who can confirm it.",
  },
  {
    q: "Is a tour request a booked showing?",
    a: "No. A request stays a request until your agent confirms a real appointment time. Both of you see the difference.",
  },
];

/** A static, labelled illustration of the workspace UI — not live data. */
function ProductPreview() {
  const rows = [
    { addr: "112 Meridian Ridge Ct", meta: "5 bd · 4.5 ba · 4,300 sqft", price: "$985,000", status: "confirmed", tour: "Scheduled · Sat 10:00 AM", you: 5, agent: 4 },
    { addr: "8 Thornbury Pl", meta: "5 bd · 5 ba · 4,650 sqft", price: "$1,150,000", status: "verify", tour: "Tour requested", you: 3, agent: null },
    { addr: "27 Larkspur Way", meta: "4 bd · 3 ba · 3,100 sqft", price: "$799,000", status: "fail", tour: null, you: null, agent: null },
  ] as const;
  return (
    <figure className="rounded-xl border border-line bg-surface p-3 shadow-lg sm:p-4" aria-label="Illustration of the shared workspace">
      <div className="flex items-center justify-between gap-2 px-1 pb-3">
        <div>
          <p className="text-xs text-ink-2">Shared workspace</p>
          <p className="font-display text-base font-semibold text-ink">Home search with your agent</p>
        </div>
        <span className="rounded-pill bg-selected px-2.5 py-1 text-xs font-semibold text-selected-text">2 unread</span>
      </div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.addr} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <p className="tabular-nums font-semibold text-ink">{r.price}</p>
              <p className="text-xs text-ink-2">{r.meta}</p>
            </div>
            <p className="text-sm text-ink">{r.addr}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {r.status === "confirmed" ? (
                <span className="inline-flex items-center gap-1 rounded-pill bg-confirmed-soft px-2 py-0.5 text-xs font-semibold text-confirmed"><CheckCircle2 size={13} aria-hidden /> Confirmed match</span>
              ) : r.status === "verify" ? (
                <span className="inline-flex items-center gap-1 rounded-pill bg-review-soft px-2 py-0.5 text-xs font-semibold text-review"><CircleHelp size={13} aria-hidden /> Needs verification</span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-pill bg-fail-soft px-2 py-0.5 text-xs font-semibold text-fail"><XCircle size={13} aria-hidden /> Not a match</span>
              )}
              {r.tour ? (
                <span className="inline-flex items-center gap-1 rounded-pill bg-estimated-soft px-2 py-0.5 text-xs font-semibold text-estimated"><CalendarCheck2 size={13} aria-hidden /> {r.tour}</span>
              ) : null}
            </div>
            <p className="mt-1.5 flex gap-3 text-xs text-ink-2">
              <span>You {r.you ? <><Star size={12} aria-hidden className="inline fill-current text-review" /> {r.you}</> : "—"}</span>
              <span>Agent {r.agent ? <><Star size={12} aria-hidden className="inline fill-current text-review" /> {r.agent}</> : "—"}</span>
            </p>
          </li>
        ))}
      </ul>
      <figcaption className="px-1 pt-3 text-xs text-muted">Illustration with fictional homes.</figcaption>
    </figure>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-sm focus:bg-action focus:px-3 focus:py-2 focus:text-on-action">
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Link href="/" aria-label={`${brand.name} home`}>
            <Wordmark />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-sm px-3 py-2 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
                {n.label}
              </Link>
            ))}
            <Link href="/sign-in" className="rounded-sm px-3 py-2 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
              Sign in
            </Link>
          </nav>
          <details className="relative md:hidden">
            <summary className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-sm text-ink-2 hover:bg-surface-2 [&::-webkit-details-marker]:hidden" aria-label="Menu">
              <Menu size={22} aria-hidden />
            </summary>
            <nav aria-label="Main" className="absolute right-0 top-12 z-20 w-56 rounded-lg border border-line bg-elevated p-2 shadow-lg">
              {[...NAV, { href: "/sign-in", label: "Sign in" }].map((n) => (
                <Link key={n.href} href={n.href} className="flex min-h-11 items-center rounded-sm px-3 text-sm font-medium text-ink hover:bg-surface-2">
                  {n.label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="container-page grid items-center gap-10 py-14 md:py-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div>
            <h1 className="max-w-[18ch] font-display text-[clamp(2.6rem,6vw,4rem)] font-semibold leading-[1.05] tracking-tight text-ink">{brand.tagline}</h1>
            <p className="mt-5 max-w-xl text-lg text-ink-2">
              Match homes to what you actually need, see which details are confirmed and which still need checking, and decide with your agent in one shared space.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/try" className="inline-flex min-h-12 items-center rounded-sm bg-action px-6 text-[0.95rem] font-semibold text-on-action hover:bg-action-hover">
                Try it as an agent
              </Link>
              <Link href="/feed" className="inline-flex min-h-12 items-center rounded-sm border border-line-strong bg-surface px-6 text-[0.95rem] font-semibold text-ink hover:bg-surface-2">
                Browse as a buyer
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">No sign-up to try. Currently serving the {brand.market.split(",")[0]} area; the demo uses fictional homes and clients.</p>
          </div>
          <ProductPreview />
        </section>

        {/* How it works */}
        <section id="product" className="scroll-mt-4 border-t border-line bg-surface">
          <div className="container-page py-16">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">How it works</h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {STEPS.map(({ Icon, title, body }, i) => (
                <li key={title} className="border-t border-line pt-5">
                  <span className="grid h-10 w-10 place-items-center rounded-sm bg-selected text-selected-text">
                    <Icon size={20} aria-hidden />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-ink">
                    <span className="sr-only">Step {i + 1}: </span>
                    {title}
                  </h3>
                  <p className="mt-1.5 text-ink-2">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Buyers / agents */}
        <section className="border-t border-line">
          <div className="container-page grid gap-10 py-16 md:grid-cols-2">
            <div id="buyers" className="scroll-mt-4">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">For buyers</h2>
              <ul className="mt-5 space-y-3 text-ink-2">
                <li className="flex gap-3"><Search size={20} aria-hidden className="mt-0.5 shrink-0 text-action" /> Quick filters, or the full builder for floor-by-floor requirements.</li>
                <li className="flex gap-3"><Star size={20} aria-hidden className="mt-0.5 shrink-0 text-action" /> Rate homes and pass with a reason — each person in your household separately.</li>
                <li className="flex gap-3"><MessageSquare size={20} aria-hidden className="mt-0.5 shrink-0 text-action" /> Ask about a specific home right on that home, and see your agent&apos;s answer there.</li>
              </ul>
              <Link href="/feed" className="mt-6 inline-flex min-h-11 items-center text-sm font-semibold text-action hover:underline">Start searching →</Link>
            </div>
            <div id="agents" className="scroll-mt-4">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">For agents</h2>
              <ul className="mt-5 space-y-3 text-ink-2">
                <li className="flex gap-3"><BellRing size={20} aria-hidden className="mt-0.5 shrink-0 text-action" /> A Hot Sheet that keeps truly new listings apart from edited old ones.</li>
                <li className="flex gap-3"><Users size={20} aria-hidden className="mt-0.5 shrink-0 text-action" /> See which clients each new listing fits, and share it into their workspace.</li>
                <li className="flex gap-3"><CalendarCheck2 size={20} aria-hidden className="mt-0.5 shrink-0 text-action" /> Tour requests and confirmed showings tracked separately, with history.</li>
              </ul>
              <div className="mt-6 flex flex-wrap gap-x-6">
                <Link href="/try" className="inline-flex min-h-11 items-center text-sm font-semibold text-action hover:underline">Try the agent side, no sign-up →</Link>
                <Link href="/pricing" className="inline-flex min-h-11 items-center text-sm font-semibold text-action hover:underline">See agent plans →</Link>
              </div>
            </div>
          </div>
        </section>

        {/* Optional Vastu */}
        <section className="border-t border-line bg-surface">
          <div className="container-page flex flex-col gap-6 py-14 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <h2 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight text-ink">
                <Compass size={22} aria-hidden className="text-action" /> Optional Vastu facing tools
              </h2>
              <p className="mt-2 text-ink-2">
                Turn them on to require or prefer a facing direction. Facing is labelled verified, estimated or unknown — never guessed as fact. Turn them off and they disappear everywhere.
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-line">
          <div className="container-page max-w-3xl py-16">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">Questions</h2>
            <div className="mt-6 divide-y divide-line border-y border-line">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-4">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden className="text-xl text-ink-2 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-2 text-ink-2">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface-2">
        <div className="container-page flex flex-col gap-4 py-8 text-sm text-ink-2 md:flex-row md:items-center md:justify-between">
          <Wordmark />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/pricing" className="hover:text-ink">Pricing</Link>
            <Link href="/sign-in" className="hover:text-ink">Sign in</Link>
            {CONTACT_EMAIL ? <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-ink">Contact</a> : null}
          </nav>
          <p className="text-xs text-muted">© {new Date().getFullYear()} {brand.legalName}</p>
        </div>
      </footer>
    </div>
  );
}
