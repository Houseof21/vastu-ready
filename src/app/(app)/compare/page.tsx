import type { Metadata } from "next";
import { CompareView } from "@/components/vastu/compare-view";
import { RequirementsCompare } from "@/components/search/requirements-compare";
import { PageHeader } from "@/components/ui/status";

export const metadata: Metadata = { title: "Compare homes" };

export default function ComparePage() {
  return (
    <div className="container-page py-6">
      <PageHeader title="Compare homes" description="Two to four homes, aligned on the same facts and requirements, with unknowns shown as unknown." />
      <div className="mt-6">
        <RequirementsCompare />
        <CompareView />
      </div>
    </div>
  );
}
