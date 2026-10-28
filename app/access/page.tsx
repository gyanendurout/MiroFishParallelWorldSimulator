import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { nextParam } from "@/features/access/access-model";
import { AccessForm } from "@/features/access/components/access-form";
import { getEnv } from "@/lib/config/env";

export const metadata: Metadata = { title: "Access code" };

type Props = PageProps<"/access">;

/**
 * H9: the page `proxy.ts` sends visitors to when `ACCESS_CODE` is set and the cookie is missing. Plain `AppShell`
 * on purpose: no spend badge or any other data before the visitor is let in. With the gate off there is nothing
 * to enter, so the page sends the visitor home.
 */
export default async function AccessPage({ searchParams }: Props) {
  if (!getEnv().ACCESS_CODE) redirect("/");
  const next = nextParam((await searchParams).next);
  return (
    <AppShell trail={[{ label: "Access" }]}>
      <section aria-labelledby="access-title" className="flex max-w-measure flex-col gap-5 py-section">
        <p className="kicker">Private workspace</p>
        <h1 id="access-title" className="font-serif text-display-lg">
          Enter the access code to open the simulator.
        </h1>
        <p className="font-serif text-lead text-ink-2 italic">
          Your team shared a code for this deployment. It stays in a cookie on this device.
        </p>
        <AccessForm next={next} />
      </section>
    </AppShell>
  );
}
