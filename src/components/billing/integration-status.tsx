"use client";

import * as React from "react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";

type Item = { on: boolean; detail: string };
const LABELS: Record<string, string> = {
  accounts: "Accounts & sync (Supabase)",
  billing: "Billing (Stripe)",
  mlsInventory: "Live MLS inventory (Trestle)",
  listingsFallback: "Listings fallback (RentCast)",
  alerts: "Saved-search email alerts",
};

/** Settings → which integrations are live (booleans only; no secrets). */
export function IntegrationStatus() {
  const [data, setData] = React.useState<Record<string, Item> | null>(null);
  React.useEffect(() => {
    fetch("/api/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);
  if (!data) return null;
  return (
    <Card>
      <CardBody>
        <Eyebrow>Integrations</Eyebrow>
        <ul className="mt-2 divide-y divide-line-2 text-sm">
          {Object.entries(LABELS).map(([k, label]) => {
            const it = data[k];
            if (!it) return null;
            return (
              <li key={k} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <p className="font-medium text-ink">{label}</p>
                  <p className="text-xs text-muted">{it.detail}</p>
                </div>
                <Badge tone={it.on ? "good" : "neutral"}>{it.on ? "On" : "Off"}</Badge>
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}
