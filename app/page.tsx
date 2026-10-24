import { AppShell } from "@/components/layout/app-shell";
import { Dashboard } from "@/features/scenarios/components/dashboard";
import { FIXTURE_NOW } from "@/features/scenarios/fixtures";
import { listScenarios } from "@/features/scenarios/queries";
import { toTemplateCardModels } from "@/features/scenarios/template-model";
import { getEnv } from "@/lib/config/env";
import { SCENARIO_TEMPLATES } from "@/lib/templates";
import { systemClock } from "@/lib/utils/clock";

const DASHBOARD_LIMIT = 100;

/** UI §6.1 scenario dashboard (PD-30: the page composes the Lane B query itself). */
export default async function DashboardPage() {
  const { items } = await listScenarios({ limit: DASHBOARD_LIMIT });
  // USE_FIXTURES: a fixed clock keeps fixture screenshots stable (remove in T4.7.5).
  const now = getEnv().USE_FIXTURES ? FIXTURE_NOW : systemClock.now().getTime();
  return (
    <AppShell trail={[]}>
      <Dashboard summaries={items} templates={toTemplateCardModels(SCENARIO_TEMPLATES)} now={now} />
    </AppShell>
  );
}
