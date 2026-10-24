import { AppShell } from "@/components/layout/app-shell";
import { APP_NAME, APP_TAGLINE } from "@/lib/config/app";

// Placeholder until the scenario dashboard (docs/UI_DESIGN_SYSTEM.md section 6.1, phase 4 plan T4.2.5) is built.
export default function HomePage() {
  return (
    <AppShell trail={[]}>
      <h1 className="max-w-measure font-serif text-display-lg">{APP_NAME}</h1>
      <p className="mt-4 max-w-measure font-serif text-lead text-ink-2 italic">{APP_TAGLINE}</p>
    </AppShell>
  );
}
