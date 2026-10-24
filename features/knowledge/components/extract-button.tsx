"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";

import { startExtractionAction } from "../actions";

/** Starts (or restarts) knowledge extraction and refreshes the page. */
export function ExtractButton({ scenarioId, label }: Readonly<{ scenarioId: string; label: string }>) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const run = async () => {
    setPending(true);
    const result = await startExtractionAction(scenarioId);
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    notify.success(result.data.alreadyRunning ? "Already reading your seeds." : "Reading your seeds…");
    router.refresh();
  };
  return (
    <Button variant="secondary" loading={pending} onClick={() => void run()}>
      {label}
    </Button>
  );
}
