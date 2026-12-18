import type { Inventory } from "@/domain/builder";

/** FICTIONAL builder inventory for demo mode. Names are invented; not real builders. */
export function demoInventory(now: number): Inventory {
  return {
    asOf: now - 5 * 86_400_000,
    source: "Demo data — fictional builders",
    demo: true,
    plans: [
      { id: "pl-aspen", builder: "Example Homes (fictional)", name: "Aspen", basePrice: 615_000, beds: 4, baths: 3, sqft: 2850, stories: 2, primaryLevel: "main", bedroomsMain: 2, garageSpaces: 2 },
      { id: "pl-birch", builder: "Example Homes (fictional)", name: "Birch Ranch", basePrice: 560_000, beds: 3, baths: 2, sqft: 2200, stories: 1, primaryLevel: "main", bedroomsMain: 3, garageSpaces: 2 },
      { id: "pl-cedar", builder: "Sample Builders Co. (fictional)", name: "Cedar", basePrice: 690_000, beds: 5, baths: 4, sqft: 3400, stories: 2, primaryLevel: "upper", bedroomsMain: 1, garageSpaces: 3 },
    ],
    lots: [
      { id: "lt-12", community: "Willow Bend (fictional)", city: "Apex", lotNumber: "12", premium: 25_000, status: "available", frontage: "E" },
      { id: "lt-14", community: "Willow Bend (fictional)", city: "Apex", lotNumber: "14", premium: 0, status: "available", frontage: "N" },
      { id: "lt-20", community: "Maple Crossing (fictional)", city: "Holly Springs", lotNumber: "20", premium: 15_000, status: "available", frontage: "W" },
      { id: "lt-21", community: "Maple Crossing (fictional)", city: "Holly Springs", lotNumber: "21", premium: 0, status: "reserved", frontage: "E" },
    ],
    compat: [
      { lotId: "lt-12", planId: "pl-aspen", buildable: "confirmed", installedFacing: "E" },
      { lotId: "lt-12", planId: "pl-birch", buildable: "confirmed", installedFacing: "E" },
      { lotId: "lt-14", planId: "pl-aspen", buildable: "confirmed", installedFacing: null },
      { lotId: "lt-20", planId: "pl-cedar", buildable: "not_buildable", installedFacing: null },
      { lotId: "lt-20", planId: "pl-birch", buildable: "confirmed", installedFacing: "W" },
    ],
  };
}
