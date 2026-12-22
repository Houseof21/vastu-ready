import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { SharedClientView } from "@/components/team/shared-client-view";

export const metadata: Metadata = { title: "Client workspace", robots: { index: false } };

export default async function SharedClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Container className="py-6">
      <SharedClientView id={id} />
    </Container>
  );
}
