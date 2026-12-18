import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { AgentDashboard } from "@/components/dashboard/agent-dashboard";

export const metadata: Metadata = { title: "Today" };

export default function DashboardPage() {
  return (
    <Container className="py-8">
      <AgentDashboard />
    </Container>
  );
}
