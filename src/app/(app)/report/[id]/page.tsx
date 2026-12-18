import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { PrintableReport } from "@/components/property/printable-report";

export const metadata: Metadata = { title: "Client report", robots: { index: false } };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Container className="py-8 print:py-0">
      <PrintableReport id={id} />
    </Container>
  );
}
