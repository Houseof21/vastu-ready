import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { SavedList } from "@/components/vastu/saved-list";

export const metadata: Metadata = { title: "Saved homes" };

export default function SavedPage() {
  return (
    <Container className="py-6">
      <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Saved homes</h1>
      <p className="mt-2 max-w-2xl text-ink-2">
        Everything you&apos;ve saved or reacted to, in one place.
      </p>
      <div className="mt-8">
        <SavedList />
      </div>
    </Container>
  );
}
