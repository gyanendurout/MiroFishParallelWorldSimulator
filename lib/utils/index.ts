// Class-name merging for Tailwind: the `utils` alias in components.json (`@/lib/utils`). `cn` is shadcn's
// clsx + tailwind-merge engine configured with the PWS token scales (./cn.ts); import it from here, never
// from the "cn" package directly (CONVENTIONS.md section 10).
export { cn } from "./cn";
