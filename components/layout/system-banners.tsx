import { CircleXIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type SystemBanner = Readonly<{
  id: string;
  tone: "info" | "warning" | "destructive";
  text: string;
  href: string;
}>;

const TONE_CLASS: Record<SystemBanner["tone"], string> = {
  info: "bg-world-wash text-world-ink",
  warning: "bg-warning-wash text-warning-ink",
  destructive: "border-b border-destructive bg-card text-negative-ink",
};
const TONE_ICON = { info: InfoIcon, warning: TriangleAlertIcon, destructive: CircleXIcon } as const;

/**
 * Full-width strips under the skip link, above the sticky masthead (they scroll away). Presentational: the root
 * layout decides which banners apply from the environment (PD-14, PD-39). Only the destructive ones are live regions.
 */
export function SystemBanners({ banners }: { readonly banners: readonly SystemBanner[] }) {
  if (banners.length === 0) return null;
  return (
    <div data-print="hide" className="flex flex-col">
      {banners.map((banner) => {
        const Icon = TONE_ICON[banner.tone];
        return (
          <div
            key={banner.id}
            role={banner.tone === "destructive" ? "status" : undefined}
            className={cn("flex items-start gap-3 px-gutter py-2 text-sm", TONE_CLASS[banner.tone])}
          >
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p className="min-w-0 flex-1 text-pretty">{banner.text}</p>
            <Link href={banner.href} className="shrink-0 font-medium underline underline-offset-3">
              Settings
            </Link>
          </div>
        );
      })}
    </div>
  );
}
