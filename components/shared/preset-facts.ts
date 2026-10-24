import type { RunPresetDef } from "@/lib/templates";

export type PresetId = "quick" | "standard" | "thorough";
export type PresetFacts = Readonly<{
  id: PresetId;
  label: string;
  size: number;
  replicas: number;
  rounds: number;
  costBand: string;
}>;

/** UI §11.1 "Typical cost" column; static bands, since R15 needs a world to estimate (gap G8). */
const COST_BANDS: Readonly<Record<PresetId, string>> = {
  quick: "≈ $0.05",
  standard: "≈ $0.5–0.9",
  thorough: "≈ $2.5–4",
};
const ORDER: readonly PresetId[] = ["quick", "standard", "thorough"];

/** The three run presets as card facts, in UI order (Lane A's RUN_PRESETS carries size, replicas and rounds). */
export function presetFacts(presets: Readonly<Record<PresetId, RunPresetDef>>): PresetFacts[] {
  return ORDER.map((id) => {
    const preset = presets[id];
    return {
      id,
      label: preset.label,
      size: preset.size,
      replicas: preset.replicas,
      rounds: preset.schedule.rounds,
      costBand: COST_BANDS[id],
    };
  });
}

/** "80 · 3× · 16 rd" */
export function presetLine(facts: PresetFacts): string {
  return `${facts.size} · ${facts.replicas}× · ${facts.rounds} rd`;
}
