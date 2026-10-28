"use client";

import { ChevronDownIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate } from "@/lib/utils/format";
import { scenarioHref } from "@/lib/utils/routes";

export type WorldVersion = Readonly<{
  id: string;
  version: number;
  builtAt: string | null;
  createdAt: string;
  /** Labels of the run groups that used this version ("A", "B"). */
  usedBy: readonly string[];
}>;

type Props = Readonly<{
  scenarioId: string;
  versions: readonly WorldVersion[];
  currentId: string;
  /** Tab that hosts the menu: version pages keep the user where they are. */
  tab: "world" | "runs";
}>;

/** "World v2 (current) ▾": lists versions with date and the runs that used them (UI §11.5). */
export function WorldVersionMenu({ scenarioId, versions, currentId, tab }: Props) {
  const router = useRouter();
  const newest = Math.max(...versions.map((v) => v.version));
  const shown = versions.find((v) => v.id === currentId);
  if (!shown) return null;
  const label = (v: WorldVersion) => `World v${v.version}${v.version === newest ? " (current)" : ""}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="secondary" size="sm" />}>
        {label(shown)}
        <ChevronDownIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {versions
          .toSorted((a, b) => b.version - a.version)
          .map((v) => (
            <DropdownMenuItem
              key={v.id}
              onClick={() => router.push(scenarioHref(scenarioId, { tab, world: v.id }))}
            >
              <span className="flex flex-col">
                <span>{label(v)}</span>
                <span className="readout text-xs text-muted-foreground">
                  {formatDate(v.builtAt ?? v.createdAt)}
                  {v.usedBy.length ? ` · used by Run ${v.usedBy.join(", ")}` : ""}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
