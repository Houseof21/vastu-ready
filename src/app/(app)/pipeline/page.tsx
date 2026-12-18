import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { PipelineBoard } from "@/components/crm/pipeline-board";

export const metadata: Metadata = { title: "Pipeline" };

export default function PipelinePage() {
  return (
    <Container className="py-8">
      <PipelineBoard />
    </Container>
  );
}
