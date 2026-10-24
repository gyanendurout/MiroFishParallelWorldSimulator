import { CheckIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

import { TEMPLATE_ICONS, type TemplateCardModel } from "../template-model";

function Body({ model }: { readonly model: TemplateCardModel }) {
  const Icon = TEMPLATE_ICONS[model.id];
  return (
    <>
      {Icon ? <Icon aria-hidden strokeWidth={1.5} className="size-5 text-world-ink" /> : null}
      <span className="text-lg font-semibold">{model.label}</span>
      <span className="font-serif text-md text-ink-2 italic">{model.questionShape}</span>
      {model.events.length ? (
        <span className="mt-auto flex flex-wrap gap-1.5 pt-1 readout text-xs text-muted-foreground">
          {model.events.map((event) => (
            <span key={event} className="rounded-sm bg-muted px-1.5 py-0.5">
              {event}
            </span>
          ))}
        </span>
      ) : null}
    </>
  );
}

const CARD =
  "relative flex h-full min-w-0 flex-col items-start gap-2 rounded-lg border border-border bg-card px-5 pt-4 pb-5 text-left shadow-sheet transition-[box-shadow,border-color,transform] duration-(--dur-2) hover:border-border-strong hover:shadow-lift";

type TemplateCardProps = Readonly<
  | { model: TemplateCardModel; mode: "link" }
  | {
      model: TemplateCardModel;
      mode: "radio";
      checked: boolean;
      onSelect: (id: string) => void;
      /** Locked after a world exists (R4 locked_after_world): not selectable by pointer or keyboard. */
      disabled?: boolean;
    }
>;

/** UI §5.2: on `/` a link to the wizard; in the wizard a radio card (2 px signal border + wash + check when selected). */
export function TemplateCard(props: TemplateCardProps) {
  if (props.mode === "link") {
    return (
      <Link
        href={`/scenarios/new?template=${props.model.id}`}
        className={cn(CARD, "hover:-translate-y-px")}
      >
        <Body model={props.model} />
      </Link>
    );
  }
  const { model, checked, onSelect, disabled = false } = props;
  return (
    <label
      className={cn(
        CARD,
        "cursor-pointer has-checked:border-primary has-checked:bg-signal-wash has-checked:shadow-[inset_0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-60",
      )}
    >
      <input
        type="radio"
        name="template"
        value={model.id}
        checked={checked}
        onChange={() => onSelect(model.id)}
        disabled={disabled}
        className="sr-only"
      />
      {checked ? (
        <CheckIcon aria-hidden className="absolute top-3 right-3 size-4 text-signal-ink" />
      ) : null}
      <Body model={model} />
    </label>
  );
}
