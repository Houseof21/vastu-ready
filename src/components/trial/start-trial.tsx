"use client";

import { resetDemoAnchor } from "@/lib/demo-anchor";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useHydrated, useUserState } from "@/components/providers/user-state";
import { seedDemoClients } from "@/lib/demo-clients";
import { emptyRealtorProfile } from "@/domain/realtor";
import { setTrial } from "@/lib/trial";

/** The first trial release stored "You" as the agent name when none was given; treat it as no name. */
const LEGACY_PLACEHOLDER = "You";

/** Sets this browser up as an agent with two fictional clients, then opens the dashboard. */
export function StartTrial() {
  const router = useRouter();
  const hydrated = useHydrated();
  const { realtorProfile, workspaces, savedSearches, setRole, setRealtorProfile, upsertWorkspace, upsertSavedSearch } = useUserState();
  const [name, setName] = React.useState("");
  const [brokerage, setBrokerage] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!hydrated || !realtorProfile) return;
    void (async () => {
      await Promise.resolve();
      setName((n) => n || (realtorProfile.name === LEGACY_PLACEHOLDER ? "" : realtorProfile.name));
      setBrokerage((b) => b || realtorProfile.brokerage);
    })();
  }, [hydrated, realtorProfile]);

  function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    // No name given → no name (the dashboard says "Today" instead of greeting "You").
    const stored = realtorProfile?.name === LEGACY_PLACEHOLDER ? "" : realtorProfile?.name;
    const agentName = name.trim() || stored || "";
    setRealtorProfile({ ...(realtorProfile ?? emptyRealtorProfile()), name: agentName, brokerage: brokerage.trim() || realtorProfile?.brokerage || "" });
    setRole("realtor");
    // Seed the two trial clients once (identified by their saved searches); a returning visitor keeps their own.
    if (!savedSearches.some((x) => x.id.startsWith("ss-demoA-"))) {
      const d = seedDemoClients(agentName || "Your agent");
      resetDemoAnchor(); // a new trial gets one fresh, fixed sample history
      d.workspaces.forEach(upsertWorkspace);
      d.searches.forEach(upsertSavedSearch);
    }
    // A sample workspace made earlier from the buyer side names the client "You";
    // seen from the agent side that reads as the agent. Give it a client name.
    for (const w of workspaces) {
      if (w.id.startsWith("ws-demo-") && w.clientName === "You") upsertWorkspace({ ...w, clientName: "Sample client (fictional)" });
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
