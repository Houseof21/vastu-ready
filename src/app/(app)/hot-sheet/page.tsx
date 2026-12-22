"use client";

import { Container } from "@/components/ui/primitives";
import { HotSheetV2 } from "@/components/hotsheet/hot-sheet-v2";

export default function HotSheetPage() {
  return (
    <Container className="py-6">
      <HotSheetV2 />
    </Container>
  );
}
