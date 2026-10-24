import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { IS_DEV_UI_ENABLED } from "@/lib/config/app";

import { ChartsSection } from "./_sections/charts";
import { ConfirmSection } from "./_sections/confirm";
import { FeedbackSection } from "./_sections/feedback";
import { HeadersSection } from "./_sections/headers";
import { PrimitivesSection } from "./_sections/primitives";
import { ScenariosSection } from "./_sections/scenarios";
import { SeedsSection } from "./_sections/seeds";
import { StatusSection } from "./_sections/status";
import { WorldBitsSection } from "./_sections/world-bits";

export const metadata: Metadata = { title: "UI gallery" };

// Each component task adds one entry (phase 4 plan T4.1); every visual check screenshots this page.
const SECTIONS = [
  { id: "primitives", title: "Primitives", Section: PrimitivesSection },
  { id: "status", title: "Status and cost", Section: StatusSection },
  { id: "headers", title: "Page headers", Section: HeadersSection },
  { id: "feedback", title: "Empty, error and callouts", Section: FeedbackSection },
  { id: "confirm", title: "Confirmations", Section: ConfirmSection },
  { id: "world", title: "World pieces", Section: WorldBitsSection },
  { id: "charts", title: "Charts", Section: ChartsSection },
  { id: "scenarios", title: "Scenarios", Section: ScenariosSection },
  { id: "seeds", title: "Seeds", Section: SeedsSection },
] as const;

function GalleryContents() {
  return (
    <nav aria-label="Gallery sections" className="mt-stack border-y border-border py-3">
      <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {SECTIONS.map(({ id, title }, index) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="inline-flex min-h-6 items-baseline gap-2 text-signal-ink underline decoration-1 underline-offset-3 hover:decoration-2"
            >
              <span className="readout text-xs text-muted-foreground">§{index + 1}</span>
              {title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default function DevUiPage() {
  if (!IS_DEV_UI_ENABLED) notFound();
  return (
    <AppShell trail={[{ label: "Dev" }, { label: "UI gallery" }]} width="wide">
      <p className="kicker">Development build · Component gallery</p>
      <h1 className="mt-2 font-serif text-display-lg">UI gallery</h1>
      <p className="mt-3 max-w-measure font-serif text-lead text-ink-2 italic">
        Every shared component in every state, on paper and in the observatory.
      </p>
      <GalleryContents />
      {SECTIONS.map(({ id, title, Section }, index) => (
        <section key={id} id={id} aria-labelledby={`${id}-title`} className="mt-section">
          <h2 id={`${id}-title`} className="flex items-baseline gap-3 font-serif text-display-md">
            <span className="readout text-sm text-muted-foreground">§{index + 1}</span>
            {title}
          </h2>
          <div className="mt-stack flex flex-col gap-8">
            <Section />
          </div>
        </section>
      ))}
    </AppShell>
  );
}
