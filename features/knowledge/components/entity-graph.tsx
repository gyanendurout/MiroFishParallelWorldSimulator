"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/** react-force-graph needs `window`: the canvas loads on the client only (Next 16: ssr:false lives in a Client Component). */
export const EntityGraph = dynamic(
  () => import("./entity-graph-canvas").then((module) => module.EntityGraphCanvas),
  {
    ssr: false,
    loading: () => (
      <Skeleton
        aria-hidden
        className="h-[max(30rem,calc(100dvh-12rem))] w-full rounded-none bg-transparent"
      />
    ),
  },
);
