import type { Metadata } from "next";
import { Suspense } from "react";
import { Discover } from "@/components/search/discover";

export const metadata: Metadata = { title: "Discover homes" };

export default function FeedPage() {
  return (
    <div className="container-page py-6">
      <Suspense>
        <Discover />
      </Suspense>
    </div>
  );
}
