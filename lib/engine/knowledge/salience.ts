// lib/engine/knowledge/salience.ts
import type { EntityType } from "@/lib/engine/schemas";

import { SALIENCE_TYPE_WEIGHT } from "../constants";
import { mean } from "../math";
import { normalizeName } from "./normalize";

/** ln(1 + mentions) × typeWeight × (1 + 0.5·[name or alias appears in the focus text]). */
export function entitySalience(
  e: {
    readonly name: string;
    readonly aliases: readonly string[];
    readonly mentions: number;
    readonly type: EntityType;
  },
  focusText: string,
): number {
  const focus = ` ${normalizeName(focusText)} `;
  const hit = [e.name, ...e.aliases].some((n) => {
    const nn = normalizeName(n);
    return nn !== "" && focus.includes(` ${nn} `);
  });
  return Math.log1p(e.mentions) * SALIENCE_TYPE_WEIGHT[e.type] * (hit ? 1.5 : 1);
}

/** Mean salience of the fact's entities × confidence; 0 without entities. */
export function factSalience(entitySaliences: readonly number[], confidence: number): number {
  return (mean(entitySaliences) ?? 0) * confidence;
}
