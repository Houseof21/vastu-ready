import type { Metadata } from "next";
import { Suspense } from "react";
import { Container } from "@/components/ui/primitives";
import { ManualEntryForm } from "@/components/analyze/manual-form";

export const metadata: Metadata = { title: "Analyze a home — manual entry" };

export default function ManualAnalyzePage() {
  return (
    <Container className="py-6">
      <div className="mx-auto max-w-3xl">
        <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Analyze a home</h1>
        <p className="mt-2 text-ink-2">
          Enter what you know. Anything you leave as &ldquo;Unknown&rdquo; is flagged to verify — never guessed.
          Your report is built entirely from these details and saved so you can reopen, edit, and compare it.
        </p>
        <div className="mt-6">
          <Suspense fallback={<div className="py-24 text-center text-muted">Loading…</div>}>
            <ManualEntryForm />
          </Suspense>
        </div>
      </div>
    </Container>
  );
}
