// lib/engine/population/repair.ts — the facade for edited and stored specs (API R12); the §3.2 rules live in T1.2b's normalizePopulationSpec
import { z } from "zod";

import {
  NormalizationError,
  normalizePopulationSpec,
  PopulationSpecLLMSchema,
  type FixedSegment,
  type PopulationSpec,
  type PopulationSpecLLM,
} from "@/lib/engine/schemas";

export type SpecRepair =
  | { readonly ok: true; readonly spec: PopulationSpec; readonly repairs: readonly string[] }
  | { readonly ok: false; readonly issues: readonly string[] };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const zodIssues = (error: z.ZodError): string[] =>
  error.issues.map((i) => `${i.path.map(String).join(".")}: ${i.message}`);

/** Accepts a domain-shaped spec (tuple ages, affinity records, variable records) and converts it to the wire shape. */
function asWireShape(spec: unknown): unknown {
  if (!isRecord(spec)) return spec;
  const segments = Array.isArray(spec.segments)
    ? spec.segments.map((s: unknown) => {
        if (!isRecord(s) || !isRecord(s.demographics) || !Array.isArray(s.demographics.ageRange))
          return s;
        const [min, max] = s.demographics.ageRange as unknown[];
        return { ...s, demographics: { ...s.demographics, ageRange: { min, max } } };
      })
    : spec.segments;
  const communities = Array.isArray(spec.communities)
    ? spec.communities.map((c: unknown) =>
        isRecord(c) && isRecord(c.segmentAffinity)
          ? {
              ...c,
              segmentAffinity: Object.entries(c.segmentAffinity).map(([segmentId, weight]) => ({
                segmentId,
                weight,
              })),
            }
          : c,
      )
    : spec.communities;
  const worldVariables = isRecord(spec.worldVariables)
    ? Object.entries(spec.worldVariables).map(([key, value]) => ({ key, value: String(value) }))
    : spec.worldVariables;
  return { ...spec, segments, communities, worldVariables };
}

/** The user owns ids, names, shares and descriptions of kept segments; everything else is normalised. */
const kept = (raw: PopulationSpecLLM): FixedSegment[] =>
  raw.segments.map((s) => ({ id: s.id, name: s.name, share: s.share, description: s.description }));

/**
 * ENGINE §3.2 for an edited or stored spec: "generated" repairs freely; other sources keep the user's shares.
 * A spec the rules cannot repair (wire shape, fewer than four segments, a strict-schema violation) is reported
 * as issues; any other error is a bug and propagates.
 */
export function repairPopulationSpec(
  spec: unknown,
  options: { readonly source: "generated" | "library" | "user" | "edited" },
): SpecRepair {
  const wire = PopulationSpecLLMSchema.safeParse(asWireShape(spec));
  if (!wire.success) return { ok: false, issues: zodIssues(wire.error) };
  try {
    const source =
      options.source === "generated" ? "seeds" : options.source === "user" ? "user" : "library";
    const result = normalizePopulationSpec(wire.data, {
      source,
      ...(source === "seeds" ? {} : { fixedSegments: kept(wire.data) }),
      defaultCommunities: [],
    });
    return { ok: true, spec: result.spec, repairs: result.repairs };
  } catch (error) {
    if (error instanceof NormalizationError) return { ok: false, issues: [...error.issues] };
    if (error instanceof z.ZodError) return { ok: false, issues: zodIssues(error) };
    throw error;
  }
}
