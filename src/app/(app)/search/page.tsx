import type { Metadata } from "next";
import { Suspense } from "react";
import { Container } from "@/components/ui/primitives";
import { DreamHomeSearch } from "@/components/search/dream-home-search";

export const metadata: Metadata = { title: "Dream Home Search" };

export default function SearchPage() {
  return (
    <Container className="py-8">
      <Suspense>
        <DreamHomeSearch />
      </Suspense>
    </Container>
  );
}
