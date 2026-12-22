"use client";

import { useRouter } from "next/navigation";
import { Container, Card, CardBody } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";

/** Shown to buyers who open an agent-only page (e.g. an old link to /dashboard). */
export function AgentOnlyNotice() {
  const router = useRouter();
  const { setRole } = useUserState();
  return (
    <Container className="py-10">
      <Card className="mx-auto max-w-lg">
        <CardBody>
          <h1 className="font-display text-2xl font-semibold text-ink">This page is for agents</h1>
          <p className="mt-2 text-ink-2">
            You&apos;re using the buyer view, so agent tools like the Hot Sheet and client list are hidden.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <ButtonLink href="/home">Go to my home search</ButtonLink>
            <Button
              variant="secondary"
              onClick={() => {
                setRole("realtor");
                router.refresh();
              }}
            >
              I&apos;m an agent, switch view
            </Button>
          </div>
        </CardBody>
      </Card>
    </Container>
  );
}
