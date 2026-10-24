import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type EvidenceGrade = "E1" | "E2" | "E3" | "E4" | "E5";

const SCALE: ReadonlyArray<readonly [EvidenceGrade, string, string]> = [
  ["E1", "in-market", "in-market behaviour"],
  ["E2", "calibrated", "incentive-aligned or choice-based human data with calibration"],
  ["E3", "stated", "uncalibrated human stated preference"],
  ["E4", "synthetic", "synthetic only"],
  ["E5", "analog", "analogs or expert judgment"],
];

type EvidenceBadgeProps = Readonly<{ grade?: EvidenceGrade; compact?: boolean }>;

/** UI §11.4: readout pill `E4 · synthetic`; compact `E4` in rows and quote cards; the tooltip lists the scale. */
export function EvidenceBadge({ grade = "E4", compact = false }: EvidenceBadgeProps) {
  const short = SCALE.find(([id]) => id === grade)?.[1] ?? "";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="inline-flex h-6 items-center rounded-full border border-border-strong px-2 readout text-xs whitespace-nowrap text-world-ink"
          />
        }
      >
        <span className="sr-only">Evidence grade </span>
        {compact ? grade : `${grade} · ${short}`}
      </TooltipTrigger>
      <TooltipContent>
        <div>
          <p className="font-semibold">Evidence grade</p>
          <ul className="mt-1 flex flex-col gap-0.5 text-xs">
            {SCALE.map(([id, , long]) => (
              <li key={id} className={id === grade ? "font-semibold" : undefined}>
                {id} {long}
              </li>
            ))}
          </ul>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
