"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, Eyebrow } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { CriteriaBuilder } from "@/components/search/criteria-builder";
import { emptySavedSearch, NOTIFY_LABEL, type SavedSearch, type NotificationChoice } from "@/domain/search";
import { canSave, criteriaOf, type SearchCriteria } from "@/domain/criteria";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches } from "@/lib/use-matches";

/**
 * Create or edit a saved search (a buyer/client search profile). Criteria use the
 * shared Dream Home model; legacy searches are migrated on open without weakening
 * any hard requirement. Saving is blocked while criteria contain errors.
 */
export function SavedSearchForm({
  existing,
  initialCriteria,
  onSaved,
}: {
  existing?: SavedSearch;
  initialCriteria?: SearchCriteria;
  onSaved?: (s: SavedSearch) => void;
}) {
  const router = useRouter();
  const { upsertSavedSearch, workspaces, role } = useUserState();
  const rid = React.useId();
  const [s, setS] = React.useState<SavedSearch>(() => existing ?? emptySavedSearch(`ss-${rid.replace(/:/g, "")}`));
  const [criteria, setCriteria] = React.useState<SearchCriteria>(() => initialCriteria ?? criteriaOf(s));
  const [alertsOn, setAlertsOn] = React.useState(false);
  const props = useAllProperties();
  const buckets = useMatches(criteria, props);

  React.useEffect(() => {
    fetch("/api/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setAlertsOn(Boolean(j?.alerts?.on && (j?.mlsInventory?.on || j?.listingsFallback?.on))))
      .catch(() => setAlertsOn(false));
  }, []);

  const valid = canSave(criteria);

  function save() {
    if (!valid) return;
    const saved: SavedSearch = {
      ...s,
      name: s.name.trim() || "Untitled search",
      criteria,
      updatedBy: role === "realtor" ? "agent" : "buyer",
      updatedAt: Date.now(),
    };
    upsertSavedSearch(saved);
    if (onSaved) onSaved(saved);
    else router.push(`/searches/${saved.id}`);
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardBody>
          <label htmlFor="search-name"><Eyebrow>Search name</Eyebrow></label>
          <input
            id="search-name"
            value={s.name}
            onChange={(e) => setS((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Cary ranch, primary on main"
            className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
          />
          {existing?.updatedBy ? (
            <p className="mt-1 text-xs text-muted">Last edited by the {existing.updatedBy} · {new Date(existing.updatedAt).toLocaleString()}</p>
          ) : null}
        </CardBody>
      </Card>

      <CriteriaBuilder
        value={criteria}
        onChange={setCriteria}
        resultCount={{ confirmed: buckets.confirmed.length, potential: buckets.potential.length }}
      />

      <Card>
        <CardBody>
          <Eyebrow>Alerts</Eyebrow>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Alert frequency">
            {(["off", "daily", "instant"] as NotificationChoice[]).map((n) => (
              <button
                key={n}
                role="radio"
                aria-checked={s.notify === n}
                onClick={() => setS((p) => ({ ...p, notify: n }))}
                className={`rounded-pill border px-3 py-1.5 text-sm ${s.notify === n ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}
              >
                {n === "instant" ? "Each scheduled check" : NOTIFY_LABEL[n]}
              </button>
            ))}
          </div>
          {s.notify !== "off" ? (
            <div className="mt-3 space-y-1">
              <p className="text-xs font-medium text-ink">Also tell me when (optional)</p>
              {([
                ["priceIntoBudget", "A home's price drops into the budget"],
                ["backOnMarket", "A matching home comes back on the market"],
              ] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-sm text-ink-2">
                  <input
                    type="checkbox"
                    checked={!!s.alertCategories?.[k]}
                    onChange={(e) =>
                      setS((p) => ({
                        ...p,
                        alertCategories: { priceIntoBudget: false, backOnMarket: false, ...p.alertCategories, [k]: e.target.checked },
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          ) : null}
          <p className="mt-2 text-xs text-muted">
            {alertsOn
              ? "Confirmed new matches are emailed after each scheduled check (currently once a day). A home is only sent once per search; homes that need verification aren't sent as matches."
              : "Your choice is saved, but email alerts aren\u2019t switched on yet (they need accounts, live listings and an email service). Results below update on demand."}
          </p>
        </CardBody>
      </Card>

      {workspaces.length > 0 ? (
        <Card>
          <CardBody>
            <label htmlFor="ws-link"><Eyebrow>Client workspace (optional)</Eyebrow></label>
            <select
              id="ws-link"
              value={s.workspaceId ?? ""}
              onChange={(e) => setS((p) => ({ ...p, workspaceId: e.target.value || null }))}
              className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
            >
              <option value="">Not linked</option>
              {workspaces.map((w) => <option key={w.id} value={w.id}>{w.clientName}</option>)}
            </select>
          </CardBody>
        </Card>
      ) : null}

      <div className="flex items-center gap-3">
        <Button variant="primary" onClick={save} disabled={!valid}>Save search</Button>
        {!valid ? <span className="text-sm text-concern">Fix the highlighted criteria to save.</span> : null}
      </div>
    </div>
  );
}
