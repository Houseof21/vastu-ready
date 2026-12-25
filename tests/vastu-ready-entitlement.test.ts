import { describe, expect, it } from "vitest";
import { planFeatures, featureForPath } from "@/domain/billing";
describe("Vastu Ready premium screening",()=>{
  it("is limited to Pro and seat plans without blocking buyer reports or basic lookup",()=>{
    for(const p of ["pro","team","brokerage"] as const) expect(planFeatures(p)).toContain("vastu_ready");
    for(const p of ["free","starter"] as const) expect(planFeatures(p)).not.toContain("vastu_ready");
    expect(featureForPath("/vastu-ready")).toBe("vastu_ready");
    expect(featureForPath("/api/vastu-ready")).toBe("vastu_ready");
    expect(featureForPath("/analyze/address")).toBeNull();
    expect(featureForPath("/property/sample")).toBeNull();
  });
});
