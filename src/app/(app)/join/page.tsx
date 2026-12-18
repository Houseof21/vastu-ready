"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Container, Card, CardBody } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { acceptInvite } from "@/lib/team-repo";

function Join() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = React.useState<{ ok?: string; error?: string } | null>(null);
  return (
    <Card className="mx-auto max-w-lg">
      <CardBody>
        <h1 className="font-display text-2xl font-semibold text-ink">Join a team or client workspace</h1>
        <p className="mt-1 text-sm text-ink-2">Invites are single-use and expire. You&apos;ll need to be signed in.</p>
        {state?.ok ? (
          <p className="mt-3 text-sm text-forest">You joined as {state.ok}. <ButtonLink size="sm" variant="ghost" href="/dashboard">Continue</ButtonLink></p>
        ) : (
          <>
            {state?.error ? <p className="mt-3 text-sm text-concern" role="alert">{state.error}</p> : null}
            <Button className="mt-4" disabled={!/^[0-9a-f]{32,}$/.test(token)} onClick={async () => { const r = await acceptInvite(token); setState(r.role ? { ok: r.role } : { error: r.error }); }}>Accept invite</Button>
            <ButtonLink className="ml-2 mt-4" variant="ghost" href={`/sign-in?next=${encodeURIComponent(`/join?token=${token}`)}`}>Sign in first</ButtonLink>
          </>
        )}
      </CardBody>
    </Card>
  );
}

export default function JoinPage() {
  return (
    <Container className="py-10">
      <Suspense><Join /></Suspense>
    </Container>
  );
}
