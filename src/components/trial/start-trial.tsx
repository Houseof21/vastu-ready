"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useHydrated, useUserState } from "@/components/providers/user-state";
import { seedDemoClients } from "@/lib/demo-clients";
import { emptyRealtorProfile } from "@/domain/realtor";
import { setTrial } from "@/lib/trial";

/** Sets this browser up as an agent with two fictional clients, then opens the dashboard. */
export function StartTrial() {
  const router = useRouter();
  const hydrated = useHydrated();
  const { realtorProfile, workspaces, setRole, setRealtorProfile, upsertWorkspace, upsertSavedSearch } = useUserState();
  const [name, setName] = React.useState("");
  const [brokerage, setBrokerage] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!hydrated || !realtorProfile) return;
    void (async () => {
      await Promise.resolve();
      setName((n) => n || realtorProfile.name);
      setBrokerage((b) => b || realtorProfile.brokerage);
    })();
  }, [hydrated, realtorProfile]);

  function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const agentName = name.trim() || realtorProfile?.name || "You";
    setRealtorProfile({ ...(realtorProfile ?? emptyRealtorProfile()), name: agentName, brokerage: brokerage.trim() || realtorProfile?.brokerage || "" });
    setRole("realtor");
    // Seed sample clients once; a returning visitor keeps their own.
    if (!workspaces.some((w) => w.id.startsWith("ws-demo"))) {
      const d = seedDemoClients(agentName);
      d.workspaces.forEach(upsertWorkspace);
      d.searches.forEach(upsertSavedSearch);
    }
    setTrial({ on: true, guideHidden: false });
    router.push("/dashboard");
  }

  return (
    <form onSubmit={start} className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-ink-2">
          Your name <span className="text-muted">(optional)</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 80))}
            autoComplete="name"
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
          />
        </label>
        <label className="text-sm text-ink-2">
          Brokerage <span className="text-muted">(optional)</span>
          <input
            value={brokerage}
            onChange={(e) => setBrokerage(e.target.value.slice(0, 120))}
            autoComplete="organization"
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-muted">Only used to label the sample workspaces in this browser.</p>
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={!hydrated || busy}>
        {busy ? "Setting up…" : "Open my agent dashboard"}
      </Button>
    </form>
  );
}
