"use client";

import { ThemeToggle } from "@/components/shell/theme";
import { AppSettings } from "@/components/shell/app-settings";

import * as React from "react";
import { Plus } from "lucide-react";
import { Container, Card, CardBody, Eyebrow } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { RealtorProfileForm } from "@/components/mls/realtor-profile-form";
import { ConnectMlsWizard } from "@/components/mls/connect-wizard";
import { ConnectionDashboard } from "@/components/mls/connection-dashboard";
import { BillingCard } from "@/components/billing/billing-card";
import { TeamSettings } from "@/components/billing/team-settings";
import { IntegrationStatus } from "@/components/billing/integration-status";
import { emptyRealtorProfile, type MlsConnection } from "@/domain/realtor";

export default function SettingsPage() {
  const { role, setRole, realtorProfile, mlsConnections, upsertConnection } = useUserState();
  const [showWizard, setShowWizard] = React.useState(false);

  const profile = realtorProfile ?? emptyRealtorProfile();

  function onDone(c: MlsConnection) {
    upsertConnection(c);
    setShowWizard(false);
  }
  function onDisconnect(c: MlsConnection) {
    upsertConnection({
      ...c,
      state: "disconnected",
      approvalStatus: "Disconnected — synchronization stopped",
      sync: { ...c.sync, cadenceLabel: "—", stale: false, lastError: null },
    });
  }

  return (
    <Container className="py-6">
      <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Settings</h1>
      <p className="mt-1 text-ink-2">Role, appearance, plan, team and data connections.</p>

      {/* Demo role switch (no auth in the demo) */}
      <Card className="mt-5">
        <CardBody>
          <h2 className="text-base font-semibold text-ink">Role</h2>
          <p className="mt-1 text-sm text-ink-2">
            Switch between the buyer and agent experience on this device.
          </p>
          <div role="radiogroup" aria-label="Role" className="mt-3 inline-flex rounded-sm border border-line bg-surface-2 p-0.5">
            {(["buyer", "realtor"] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={role === r}
                onClick={() => setRole(r)}
                className={`min-h-10 rounded-[6px] px-4 text-sm font-medium ${role === r ? "bg-surface text-ink shadow-xs" : "text-ink-2 hover:text-ink"}`}
              >
                {r === "realtor" ? "Agent" : "Buyer"}
              </button>
            ))}
          </div>
          <h2 className="mt-6 text-base font-semibold text-ink">Appearance</h2>
          <p className="mt-1 text-sm text-ink-2">Light, dark, or follow your device.</p>
          <div className="mt-3"><ThemeToggle /></div>
        </CardBody>
      </Card>

      <div className="mt-6 space-y-6">
        <AppSettings />
        <BillingCard />
        <TeamSettings />
        <RealtorProfileForm />

        <div>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-ink">MLS connections</h2>
            {!showWizard ? (
              <Button variant="primary" size="sm" onClick={() => setShowWizard(true)}>
                <Plus size={14} /> Connect your MLS
              </Button>
            ) : null}
          </div>

          {showWizard ? (
            <div className="mt-4">
              <ConnectMlsWizard profile={profile} onDone={onDone} onCancel={() => setShowWizard(false)} />
            </div>
          ) : (
            <div className="mt-4">
              <ConnectionDashboard
                connections={mlsConnections}
                onReconnect={() => setShowWizard(true)}
                onDisconnect={onDisconnect}
              />
            </div>
          )}
        </div>

        <Card>
          <CardBody>
            <Eyebrow>Activating a live feed</Eyebrow>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-2">
              <li>Apply to your MLS (e.g., Doorify MLS) for third-party data access and confirm their current data provider.</li>
              <li>E-sign the provider data license agreement (Trestle/CoreLogic for Doorify, pending confirmation).</li>
              <li>Receive your approved application&apos;s OAuth client ID &amp; secret.</li>
              <li>Enter them in the Connect flow (stored encrypted server-side) and run Test connection.</li>
            </ol>
            <p className="mt-2 text-xs text-muted">
              Until a real grant exists, connections stay pending and the hot sheet shows only clearly-labeled
              demo inventory — never a simulated live feed.
            </p>
          </CardBody>
        </Card>
        <IntegrationStatus />
      </div>
    </Container>
  );
}
