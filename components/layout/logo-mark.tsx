import { cn } from "@/lib/utils";

/**
 * Two 12 px rings offset 6 px (ink, world) whose lens-shaped overlap is signal (UI §3.9). Rendered once per page
 * (the masthead), so the clip-path id can be static.
 */
export function LogoMark({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 20 14" aria-hidden="true" className={cn("h-3.5 w-5 shrink-0", className)}>
      <defs>
        <clipPath id="pws-logo-lens">
          <circle cx="7" cy="7" r="6" />
        </clipPath>
      </defs>
      <circle cx="13" cy="7" r="6" fill="var(--primary)" clipPath="url(#pws-logo-lens)" />
      <circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--foreground)" strokeWidth="1.5" />
      <circle cx="13" cy="7" r="5.25" fill="none" stroke="var(--world)" strokeWidth="1.5" />
    </svg>
  );
}
