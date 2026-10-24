"use client";

import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";

import type { ReportAudit } from "@/lib/engine/schemas/report";

import { AuditPanel } from "./audit-panel";

/** Below 1024 px: the audit at the end of the report as an accordion. Print always shows it expanded (UI §11.4). */
export function AuditAccordion({ audit }: { readonly audit: ReportAudit | null }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const regionId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-12 border-t border-border pt-6 lg:hidden print:block">
      <h2 id={headingId} className="font-serif text-display-sm">
        <button type="button" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen((value) => !value)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
          How this report was built
          <ChevronDownIcon aria-hidden className={open ? "size-5 rotate-180 transition-transform duration-(--dur-2)" : "size-5 transition-transform duration-(--dur-2)"} />
        </button>
      </h2>
      <div id={regionId} role="region" aria-labelledby={headingId} className={open ? "mt-3" : "mt-3 hidden print:block"} data-print="expand">
        <AuditPanel audit={audit} />
      </div>
    </section>
  );
}
