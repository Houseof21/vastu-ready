"use client";

import * as React from "react";
import { useUserState, type BuilderCsv } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { importBuilderCsv, type ImportIssue } from "@/domain/builder-import";
import { demoInventory } from "@/data/demo-builders";
import type { Inventory } from "@/domain/builder";

export type InventorySource = { inventory: Inventory; kind: "team" | "device" | "demo"; issues: ImportIssue[] };

type TeamRow = { org_id: string; source_label: string; plans_csv: string; lots_csv: string; compat_csv: string; imported_at: string };

/** Newest team import (live), else this device's import, else the fictional demo. Always re-validated. */
export function useBuilderInventory(now: number): InventorySource {
  const { builderCsv } = useUserState();
  const { user, configured } = useAuth();
  const [team, setTeam] = React.useState<TeamRow | null>(null);
  React.useEffect(() => {
    if (!configured || !user) return;
    const sb = getBrowserSupabase();
    sb?.from("builder_inventories").select("org_id,source_label,plans_csv,lots_csv,compat_csv,imported_at").order("imported_at", { ascending: false }).limit(1)
      .then(({ data }) => setTeam(((data ?? [])[0] as TeamRow | undefined) ?? null));
  }, [configured, user]);
  return React.useMemo(() => {
    if (team) {
      const r = importBuilderCsv({ plans: team.plans_csv, lots: team.lots_csv, compat: team.compat_csv }, Date.parse(team.imported_at), team.source_label);
      return { inventory: r.inventory, kind: "team", issues: r.issues };
    }
    if (builderCsv) {
      const r = importBuilderCsv(builderCsv, builderCsv.importedAt, builderCsv.source);
      return { inventory: r.inventory, kind: "device", issues: r.issues };
    }
    return { inventory: demoInventory(now), kind: "demo", issues: [] };
  }, [team, builderCsv, now]);
}

export async function saveTeamInventory(csv: BuilderCsv): Promise<string | null> {
  const sb = getBrowserSupabase();
  if (!sb) return "Accounts aren't configured.";
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return "Sign in first.";
  const { data: m } = await sb.from("memberships").select("org_id").eq("user_id", u.user.id).limit(1);
  const org = (m?.[0] as { org_id: string } | undefined)?.org_id;
  if (!org) return "Create or join a team in Settings to share inventory with it.";
  const { error } = await sb.from("builder_inventories").insert({ org_id: org, source_label: csv.source, plans_csv: csv.plans, lots_csv: csv.lots, compat_csv: csv.compat, imported_by: u.user.id });
  return error ? error.message : null;
}
