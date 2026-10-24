import type { TemplateCardModel } from "../template-model";
import { TemplateCard } from "./template-card";

/** UI §6.1: seven templates (Custom included) below the scenarios; equal columns because they are items of one kind. */
export function TemplateGallery({
  templates,
}: {
  readonly templates: readonly TemplateCardModel[];
}) {
  return (
    <section aria-labelledby="templates-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-border-strong pt-4">
        <h2 id="templates-title" className="kicker">
          Start from a template
        </h2>
        <p className="readout text-xs text-muted-foreground">
          {templates.length} templates · each sets default events and a report shape
        </p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((template) => (
          <li key={template.id}>
            <TemplateCard model={template} mode="link" />
          </li>
        ))}
      </ul>
    </section>
  );
}
