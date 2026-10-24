import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import type { RunPageData } from "@/features/runs/contract-stub";
import { runPageFixture } from "@/features/runs/fixtures";
import { getEnv } from "@/lib/config/env";

const FIXTURE_PREFIX = "fx-";

/**
 * The run page's data (PD-30). Contract stub: Lane B's run queries (`loadRunGroupSnapshot`, `expandRunGroup`,
 * `getRunView`, `getRunPosts`; T3.3) are not on main, so only `fx-` fixtures resolve (USE_FIXTURES); anything else is
 * a 404. Replace this body with the composed queries when they land (T4.7.5 at the latest).
 */
export const loadRunPage = cache(async (groupId: string, replica: number): Promise<RunPageData> => {
  if (getEnv().USE_FIXTURES && groupId.startsWith(FIXTURE_PREFIX)) {
    const fixture = runPageFixture(groupId, replica);
    if (fixture) return fixture;
  }
  notFound();
});

/** `?replica=` as an integer index (the loader clamps it to the group's replicas). */
export function replicaParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const index = Number(raw);
  return Number.isInteger(index) && index >= 0 ? index : 0;
}
