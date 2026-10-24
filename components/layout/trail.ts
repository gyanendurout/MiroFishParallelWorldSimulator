export type Crumb = Readonly<{ label: string; href?: string }>;

const HOME: Crumb = { label: "Scenarios", href: "/" };

/** The back link shown instead of the trail below 768 px (UI §4.1): the closest linked ancestor, else Scenarios. */
export function backCrumb(trail: readonly Crumb[]): Crumb | null {
  if (trail.length === 0) return null;
  return (
    trail
      .slice(0, -1)
      .filter((crumb) => crumb.href)
      .at(-1) ?? HOME
  );
}
