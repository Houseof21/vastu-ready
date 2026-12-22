"use client";

import Link from "next/link";
import { ClipboardList, Compass, Mail, Sparkles } from "lucide-react";
import { Card, CardBody } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { PropertyCard } from "@/components/vastu/property-card";
import { useHasCustomPreferences, useScoredFeed } from "@/lib/use-scored";
import { PageHeader } from "@/components/ui/status";
import { useUserState } from "@/components/providers/user-state";

/**
 * Buyer home with no shared workspace yet: real next steps, not a dead end.
 * Recommendations appear only once the buyer has saved their own preferences;
 * the sample buyer profile never drives "Recommended for you".
 */
export function BuyerStart({ signedIn, onSample }: { signedIn: boolean; onSample: () => void }) {
  const custom = useHasCustomPreferences();
  const { savedSearches } = useUserState();
  const search = savedSearches[0];
  const feed = useScoredFeed();
  const picks = custom ? feed.filter((s) => s.analysis.constraints.length === 0).slice(0, 3) : [];

  const steps = [
    search
      ? {
          Icon: ClipboardList,
          title: "Your search",
          body: `${search.name}. See which homes clearly fit and which still need a detail checked.`,
          href: `/searches/${search.id}`,
          cta: "View matches",
        }
      : {
          Icon: ClipboardList,
          title: custom ? "Update what you're looking for" : "Tell us what you're looking for",
          body: "A few quick questions: area, budget, bedrooms, must-haves and deal-breakers. Vastu is optional.",
          href: custom ? "/preferences" : "/intake",
          cta: custom ? "Edit preferences" : "Start (about 3 minutes)",
        },
    {
      Icon: Mail,
      title: "Working with an agent?",
      body: "Open the invite link they send you. Your shared workspace with them appears right here.",
      href: null,
      cta: null,
    },
    {
      Icon: Compass,
      title: "Browse homes",
      body: "See homes ranked for you, with what's confirmed and what still needs checking.",
      href: "/feed",
      cta: "Discover homes",
    },
  ];

  return (
    <div className="container-page py-6">
      <PageHeader title="Your home search" description="Find the right home, together with your agent and household." />
      <ul className="mt-6 grid gap-4 md:grid-cols-3">
        {steps.map(({ Icon, title, body, href, cta }) => (
          <li key={title}>
            <Card className="h-full">
              <CardBody className="flex h-full flex-col">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-selected text-selected-text">
                  <Icon size={20} aria-hidden />
                </span>
                <h2 className="mt-3 font-display text-lg font-semibold text-ink">{title}</h2>
                <p className="mt-1 flex-1 text-sm text-ink-2">{body}</p>
                {href && cta ? (
                  <Link href={href} className="mt-4 inline-flex min-h-11 items-center font-semibold text-action hover:underline">
                    {cta} →
                  </Link>
                ) : null}
              </CardBody>
            </Card>
          </li>
        ))}
      </ul>

      {picks.length ? (
        <section className="mt-10" aria-labelledby="recs-h">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="recs-h" className="font-display text-xl font-semibold text-ink">Recommended for you</h2>
            <Link href="/feed" className="text-sm font-medium text-action hover:underline">See all</Link>
          </div>
          <p className="mt-1 text-sm text-ink-2">Ranked against your saved preferences. Homes that miss a requirement you set are left out.</p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {picks.map((s) => (
              <PropertyCard key={s.property.id} property={s.property} analysis={s.analysis} />
            ))}
          </div>
        </section>
      ) : null}

      {!signedIn ? (
        <Card className="mt-10">
          <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <Sparkles size={20} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
              <div>
                <p className="font-semibold text-ink">See how a shared workspace works</p>
                <p className="text-sm text-ink-2">A sample with fictional homes and a sample agent, saved only in this browser.</p>
              </div>
            </div>
            <Button variant="secondary" className="shrink-0" onClick={onSample}>Open sample workspace</Button>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
