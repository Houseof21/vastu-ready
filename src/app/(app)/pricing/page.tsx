import type { Metadata } from "next";
import { Suspense } from "react";
import { Container } from "@/components/ui/primitives";
import { PricingTable } from "@/components/billing/pricing-table";

export const metadata: Metadata = { title: "Pricing" };

export default function PricingPage() {
  return (
    <Container className="py-10">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Plans for every Vastu-minded search</h1>
        <p className="mt-2 text-ink-2">
          Buyers browse free. Realtors and teams get per-client auto-match with Vastu facing, a client portal, the MLS
          hot sheet, and saved-search alerts.
        </p>
      </div>
      <Suspense>
        <PricingTable />
      </Suspense>
    </Container>
  );
}
