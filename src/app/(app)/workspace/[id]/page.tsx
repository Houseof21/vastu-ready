"use client";

import { useParams } from "next/navigation";
import { WorkspaceScreen } from "@/components/workspace/workspace-screen";

export default function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  return <WorkspaceScreen id={id} />;
}
