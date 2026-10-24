"use client";

import { PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ReportAudit } from "@/lib/engine/schemas/report";

import { AuditPanel } from "./audit-panel";

const TITLE = "How this report was built";

type AuditRailProps = Readonly<{ audit: ReportAudit | null; open: boolean; onOpenChange: (open: boolean) => void }>;

/**
 * ≥ 1280 px: a 22 rem raised aside that replaces the margin column while open, or a 44 px tab with the counts.
 * 1024–1279 px: the same content in a right Sheet from a button. Hidden in print (the accordion prints instead).
 */
export function AuditRail({ audit, open, onOpenChange }: AuditRailProps) {
  const [sheet, setSheet] = useState(false);
  const counts = audit ? `${audit.citations.kept} · ${audit.citations.dropped}` : "—";
  return (
    <div data-print="hide" className="h-full print:hidden">
      <div className="hidden h-full xl:block">
        {open ? (
          <aside aria-label={TITLE} className="sticky top-20 flex max-h-[calc(100dvh-6rem)] w-88 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-card p-5 shadow-lift">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-md font-semibold">{TITLE}</h2>
              <Button size="icon-sm" variant="ghost" aria-label="Close audit panel" onClick={() => onOpenChange(false)}>
                <PanelRightCloseIcon aria-hidden />
              </Button>
            </div>
            <AuditPanel audit={audit} />
          </aside>
        ) : (
          <button
            type="button"
            aria-label={`${TITLE}: open (${counts})`}
            onClick={() => onOpenChange(true)}
            className="sticky top-20 flex h-44 w-11 flex-col items-center justify-between rounded-lg border border-border bg-card py-3 text-xs shadow-sheet hover:shadow-lift"
          >
            <PanelRightOpenIcon aria-hidden className="size-4" />
            <span className="[writing-mode:vertical-rl]">{TITLE}</span>
            <span className="readout">{counts}</span>
          </button>
        )}
      </div>
      <div className="hidden lg:block xl:hidden">
        <Button variant="secondary" size="sm" onClick={() => setSheet(true)}>
          How this was built
        </Button>
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
            <SheetHeader>
              <SheetTitle className="font-heading text-display-sm">{TITLE}</SheetTitle>
              <SheetDescription>What the writer saw, kept and dropped.</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">
              <AuditPanel audit={audit} />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
