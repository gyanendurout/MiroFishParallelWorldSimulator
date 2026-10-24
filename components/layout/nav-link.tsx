"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** The destination is current on itself and its sub-pages, never on a sibling that merely shares a prefix. */
export function isCurrentPath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

type NavLinkProps = Readonly<{ href: string; children: ReactNode; className?: string }>;

/** Global destination link; the current one carries aria-current and the 2 px signal indicator (UI §5.0 Selected). */
export function NavLink({ href, children, className }: NavLinkProps) {
  const pathname = usePathname();
  const isCurrent = isCurrentPath(pathname, href);
  return (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      className={cn(
        "inline-flex min-h-10 items-center rounded-sm px-2 text-md text-ink-2 decoration-primary decoration-2 underline-offset-8 transition-colors duration-(--dur-2) hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:underline pointer-coarse:min-h-11",
        className,
      )}
    >
      {children}
    </Link>
  );
}
