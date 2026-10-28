import type { ComponentProps } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { CostBadge } from "@/components/shared/cost-badge";
import { getSpendSummary } from "@/features/settings/queries";
import { createLogger } from "@/lib/utils/logger";

const log = createLogger("page-shell");

/** Today's spend from the ledger (addendum G1); a ledger that cannot be read hides the badge instead of the page. */
async function todaySpend() {
  try {
    const spend = await getSpendSummary();
    return (
      <CostBadge
        variant="today"
        amountUsd={spend.todayUsd}
        breakdown={[
          { label: "Today", amountUsd: spend.todayUsd },
          { label: "This month", amountUsd: spend.monthUsd },
          { label: "All time", amountUsd: spend.totalUsd },
        ]}
      />
    );
  } catch (error) {
    log.warn("spend summary unavailable", { error });
    return undefined;
  }
}

/**
 * `AppShell` plus the masthead's "Today $x.xx" badge. `components/` never imports a feature, so the page-level
 * composition lives in `app/` (PD-35); every page renders this instead of `AppShell` directly.
 */
export async function PageShell(props: ComponentProps<typeof AppShell>) {
  return <AppShell {...props} cost={props.cost ?? (await todaySpend())} />;
}
