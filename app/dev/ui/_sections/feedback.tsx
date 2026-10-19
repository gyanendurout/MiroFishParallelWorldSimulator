import { FileTextIcon, OrbitIcon } from "lucide-react";
import Link from "next/link";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { ObservatoryWindow } from "@/components/shared/observatory-window";
import { Button } from "@/components/ui/button";

import { RetryableErrorDemo } from "./feedback-demos";
import { Specimen } from "./specimen";

function EmptyStates() {
  return (
    <>
      <Specimen
        name="Empty · paper"
        note="What fills this area, how to fill it, one action (UI §8.5)."
        className="block"
      >
        <EmptyState
          icon={FileTextIcon}
          title="Nothing simulated yet."
          body="Start with a question about a launch, a price, a message or a moment you’re worried about. A first run takes about 10 minutes and a few dollars."
          action={<Button variant="primary">New scenario</Button>}
          link={
            <Link
              href="/dev/ui#callouts"
              className="text-signal-ink underline underline-offset-3 hover:decoration-2"
            >
              See an example
            </Link>
          }
        />
      </Specimen>
      <Specimen
        name="Empty · observatory"
        note="Centred on the graticule inside the glass."
        className="block"
      >
        <ObservatoryWindow label="Knowledge graph">
          <EmptyState
            surface="observatory"
            icon={OrbitIcon}
            title="Nothing mapped yet."
            body="Extract knowledge from your seeds to see who and what this world knows."
            action={<Button>Extract knowledge</Button>}
          />
        </ObservatoryWindow>
      </Specimen>
    </>
  );
}

function ErrorStates() {
  return (
    <>
      <Specimen
        name="Error · inline"
        note="Inside the affected region only; the rest of the page keeps working."
        className="block"
      >
        <RetryableErrorDemo />
      </Specimen>
      <Specimen
        name="Error · page"
        note="What happened, why, what to do; details stay behind a disclosure."
        className="block"
      >
        <ErrorState
          variant="page"
          title="Run 3 failed."
          body="The model provider stopped answering on Day 3. Resume picks up after Day 3; nothing already simulated is lost."
          details={{
            requestId: "req-7f3a",
            code: "UPSTREAM_AI",
            message: "Provider timed out after 3 retries",
          }}
          secondary={
            <Link
              href="/dev/ui#status"
              className="inline-flex min-h-10 items-center text-signal-ink underline underline-offset-3 hover:decoration-2"
            >
              View log
            </Link>
          }
        />
      </Specimen>
    </>
  );
}

function Callouts() {
  return (
    <Specimen
      name="Callouts"
      note="A 3 px rule and a wash; at most one per section."
      className="grid gap-4 md:grid-cols-2"
    >
      <Callout variant="insight" title="Club players carry the launch">
        <p>Intent among club players reached 41% by Day 3; every other segment stayed under 20%.</p>
      </Callout>
      <Callout variant="risk" title="Approved-list status is unconfirmed">
        <p>Tournament players will not switch until the paddle appears on the approved list.</p>
      </Callout>
      <Callout variant="method" title="How we got this">
        <p>Median of 3 replicas × 80 agents over 16 rounds; bands are the 10–90% range.</p>
      </Callout>
      <Callout variant="limitation" title="Synthetic evidence only">
        <p>Use these numbers to decide what to test, not as a sales forecast.</p>
      </Callout>
      <Callout variant="pivot" title="What would change our mind" className="md:col-span-2">
        <p>
          A calibration panel showing club-player intent below 15% would turn this into a no-go.
        </p>
      </Callout>
    </Specimen>
  );
}

export function FeedbackSection() {
  return (
    <>
      <EmptyStates />
      <ErrorStates />
      <div id="callouts">
        <Callouts />
      </div>
    </>
  );
}
