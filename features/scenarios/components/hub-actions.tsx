"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import type { ApiResult } from "@/lib/utils/api";

import type { HubAction } from "../hub-model";

/** Server actions arrive as props from app/ (PD-35: features never import each other). */
export type HubActionHandlers = Readonly<{
  extract: (scenarioId: string) => Promise<ApiResult<unknown>>;
  buildWorld: (scenarioId: string) => Promise<ApiResult<unknown>>;
  retryWorld: (worldId: string) => Promise<ApiResult<unknown>>;
}>;

type HubActionsProps = Readonly<{
  scenarioId: string;
  worldId: string | null;
  action: HubAction | null;
  handlers: HubActionHandlers;
}>;

const SUCCESS: Record<string, string> = {
  extract: "Reading your seeds…",
  buildWorld: "Building the world…",
  retryWorld: "Rebuilding the world…",
};

/** The one primary action of the hub; it follows the pipeline (UI §6.3). */
export function HubActions({ scenarioId, worldId, action, handlers }: HubActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  if (!action) return null;
  if (action.href) {
    return (
      <Link href={action.href} className={buttonVariants({ variant: "primary" })}>
        {action.label}
      </Link>
    );
  }
  const run = async () => {
    setPending(true);
    const call =
      action.kind === "extract"
        ? handlers.extract(scenarioId)
        : action.kind === "retryWorld" && worldId
          ? handlers.retryWorld(worldId)
          : handlers.buildWorld(scenarioId);
    const result = await call;
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    notify.success(SUCCESS[action.kind] ?? "Started.");
    router.refresh();
  };
  return (
    <Button variant="primary" loading={pending} onClick={() => void run()}>
      {action.label}
    </Button>
  );
}
