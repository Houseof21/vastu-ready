import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/config/brand";
import { Wordmark } from "@/components/brand/brand-mark";
import { StartTrial } from "@/components/trial/start-trial";

export const metadata: Metadata = {
  title: `Try ${brand.name} as an agent`,
  description:
    "See the agent side in two minutes: shared client workspaces, confirmed vs. needs-checking matches, the Hot Sheet and optional Vastu facing. No sign-up; sample data only.",
  openGraph: {
    title: `Try ${brand.name} as an agent`,
    description: "No sign-up. Two sample clients are ready for you. Takes about 5 minutes.",
  },
};

export default function TryPage() {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line">
        <div className="container-page flex h-16 items-center justify-between">
          <Link href="/" aria-label={`${brand.name} home`}>
            <Wordmark />
          </Link>
          <Link href="/pricing" className="text-sm font-medium text-ink-2 hover:text-ink">Pricing</Link>
        </div>
      </header>
      <main id="main" className="container-page py-10 md:py-16">
        <div className="mx-auto max-w-xl">
          <p className="text-sm font-semibold text-action">For realtors · early preview</p>
          <h1 className="mt-2 font-display text-[clamp(2rem,5vw,2.75rem)] font-semibold leading-tight tracking-tight text-ink">
            Try {brand.name} as an agent
          </h1>
          <p className="mt-3 text-lg text-ink-2">
            One shared space for you and your buyers: match homes to what they need, see what&apos;s confirmed vs. what still needs
            checking, and handle comments and tour requests without texting links back and forth.
          </p>
          <ul className="mt-5 space-y-1.5 text-sm text-ink-2">
            <li>• No sign-up, nothing to install. Takes about 5 minutes.</li>
            <li>• Two sample clients are set up for you. All homes and people are fictional.</li>
            <li>• Your sample clients and notes stay in this browser. Nothing is emailed or texted to anyone.</li>
          </ul>
          <StartTrial />
          <p className="mt-8 text-sm text-ink-2">
            Want the buyer&apos;s view instead? <Link href="/feed" className="font-medium text-action hover:underline">Browse sample homes</Link>.
          </p>
        </div>
      </main>
    </div>
  );
}
