"use client";

import { useParams } from "next/navigation";
import { ReviewMode } from "@/components/workspace/review-mode";

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  return <ReviewMode id={id} />;
}
