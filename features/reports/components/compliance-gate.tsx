import { CheckIcon, CircleXIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import { complianceRows } from "../report-model";

type ComplianceGateProps = Readonly<{ conditions: readonly Readonly<{ text: string; open: boolean }>[] }>;

/** G5: Condition · Status (Met / Open, Gating) · Source ("—"). Open rows carry a 3 px destructive bar. */
export function ComplianceGate({ conditions }: ComplianceGateProps) {
  if (conditions.length === 0) {
    return <p className="max-w-measure text-ink-2">No compliance or certification conditions were found in the seeds or events.</p>;
  }
  return (
    <div className="my-6 relative overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Compliance and certification conditions</caption>
        <thead>
          <tr className="border-b border-border-strong text-left text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-2 font-medium">Condition</th>
            <th scope="col" className="px-3 py-2 font-medium">Status</th>
            <th scope="col" className="px-3 py-2 font-medium">Source</th>
          </tr>
        </thead>
        <tbody>
          {complianceRows(conditions).map((row) => (
            <tr key={row.text} className={cn("border-b border-border", row.gating && "border-l-3 border-l-destructive")}>
              <td className="px-3 py-3">{row.text}</td>
              <td className="px-3 py-3 whitespace-nowrap">
                {row.gating ? (
                  <span className="inline-flex items-center gap-1.5 text-negative-ink">
                    <CircleXIcon aria-hidden className="size-4" />
                    Open
                    <span className="readout text-xs font-semibold">GATING</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <CheckIcon aria-hidden className="size-4" />
                    Met
                  </span>
                )}
              </td>
              <td className="px-3 py-3 text-muted-foreground">{row.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
