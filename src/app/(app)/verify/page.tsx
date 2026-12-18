import type { Metadata } from "next";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { VerificationQueue } from "@/components/verify/verification-queue";

export const metadata: Metadata = { title: "Verification queue" };

export default function VerifyPage() {
  return (
    <Container className="py-8">
      <Eyebrow>Agent workspace</Eyebrow>
      <h1 className="font-display text-3xl font-semibold text-ink">Verification queue</h1>
      <p className="mt-1 max-w-2xl text-ink-2">
        Details that stand between your clients and a confirmed match, most-waited-on first. Ask the listing agent,
        record the answer with its source, and every client&apos;s matches update. Listing-agent answers stay marked as
        reported until you verify them yourself.
      </p>
      <div className="mt-6">
        <VerificationQueue />
      </div>
    </Container>
  );
}
