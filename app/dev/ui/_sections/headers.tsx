import { EllipsisIcon, FileDownIcon } from "lucide-react";

import { PageHeader, PageHeaderSkeleton } from "@/components/layout/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";

import { Specimen } from "./specimen";

const QUESTION = "How will the pickleball community react to our new paddle at $219?";

function HubHeader() {
  return (
    <PageHeader
      kicker={
        <>
          <span className="kicker">Launch &amp; pricing</span>
          <StatusPill status="ready" />
        </>
      }
      title={QUESTION}
      meta={["3 seeds", "214 entities", "80 agents", "2 runs", "$1.96"]}
      actions={
        <>
          <Button variant="primary">Start run</Button>
          <Button variant="ghost" size="icon" aria-label="More scenario actions">
            <EllipsisIcon aria-hidden />
          </Button>
        </>
      }
    />
  );
}

function ReportHeader() {
  return (
    <PageHeader
      kicker={
        <span className="kicker text-world-ink">Report · Launch &amp; pricing · Simulated</span>
      }
      title={QUESTION}
      titleSize="xl"
      dek="Intent is likely to land at 23–31% among club players; $219 trails $199 on intent but holds sentiment."
      meta={["80 agents", "16 rounds", "3 replicas", "$1.96", "Oct 18, 2026"]}
      actions={
        <>
          <Button icon={<FileDownIcon aria-hidden />}>Export</Button>
          <Button variant="outline">Compare runs</Button>
        </>
      }
    />
  );
}

export function HeadersSection() {
  return (
    <>
      <Specimen
        name="Hub header"
        note="Question in the display serif; one primary action, bottom-right from 1024 px."
        className="block"
      >
        <HubHeader />
      </Specimen>
      <Specimen
        name="Report header"
        note="display-xl question, italic dek with the one-sentence answer, byline readout."
        className="block"
      >
        <ReportHeader />
      </Specimen>
      <Specimen name="Loading" note="Kicker 20%, title 80% and 55%, meta 40%." className="block">
        <PageHeaderSkeleton />
      </Specimen>
    </>
  );
}
