import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SpecimenProps = Readonly<{
  name: string;
  note?: string;
  children: ReactNode;
  className?: string;
}>;

/** One gallery row, like a type-specimen sheet: the name hangs in the left column, the specimen sits on the right. */
export function Specimen({ name, note, children, className }: SpecimenProps) {
  return (
    <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8">
      <div>
        <h3 className="kicker">{name}</h3>
        {note ? <p className="mt-1 max-w-[30ch] text-sm text-muted-foreground">{note}</p> : null}
      </div>
      <div className={cn("flex min-w-0 flex-wrap items-center gap-3", className)}>{children}</div>
    </div>
  );
}
