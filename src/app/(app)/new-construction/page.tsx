import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { NewConstruction } from "@/components/search/new-construction";

export const metadata: Metadata = { title: "New construction" };

export default function NewConstructionPage() {
  return (
    <Container className="py-6">
      <NewConstruction />
    </Container>
  );
}
