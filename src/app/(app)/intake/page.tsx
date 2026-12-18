import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { IntakeWizard } from "@/components/intake/intake-wizard";

export const metadata: Metadata = { title: "Get started" };

export default function IntakePage() {
  return (
    <Container className="py-8">
      <IntakeWizard />
    </Container>
  );
}
