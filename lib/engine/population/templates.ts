// lib/engine/population/templates.ts — glue between lib/templates data and the engine
import type { Community, ScenarioTemplate } from "@/lib/engine/schemas";
import { scenarioTemplate } from "@/lib/templates";

/** One paragraph for the population-spec prompt: the template's intent, default events and variables (ENGINE §3.3). */
export function templateGuidance(template: ScenarioTemplate): string {
  const def = scenarioTemplate(template);
  const events = def.defaultEvents.map((e) => e.title).join(", ");
  return `${def.description} Default events: ${events || "none"}. World variables: ${def.worldVariables.join(", ") || "none"}.`;
}

export function defaultCommunities(template: ScenarioTemplate): readonly Community[] {
  return scenarioTemplate(template).defaultCommunities;
}
