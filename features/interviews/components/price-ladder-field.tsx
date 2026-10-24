"use client";

import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/utils/format";

import { priceLadder } from "../panel-model";

type PriceLadderFieldProps = Readonly<{
  prices: readonly number[];
  onChange: (prices: readonly number[]) => void;
}>;

const DEFAULT_STEP = 50;

function initialFields(prices: readonly number[]) {
  const [first, second] = prices;
  const last = prices.at(-1);
  return {
    floor: first === undefined ? "" : String(first),
    ceiling: last === undefined ? "" : String(last),
    step: first !== undefined && second !== undefined ? String(second - first) : String(DEFAULT_STEP),
  };
}

type FieldProps = Readonly<{ label: string; value: string; onChange: (value: string) => void }>;

function NumberField({ label, value, onChange }: FieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input id={id} type="number" inputMode="decimal" min={0.01} step="any" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

/** UI §5.7: a price ladder is floor, ceiling and step (3–8 ascending prices); the readout shows what will be asked. */
export function PriceLadderField({ prices, onChange }: PriceLadderFieldProps) {
  const [fields, setFields] = useState(() => initialFields(prices));
  const ladder = priceLadder(Number(fields.floor), Number(fields.ceiling), Number(fields.step));
  const update = (patch: Partial<typeof fields>) => {
    const next = { ...fields, ...patch };
    setFields(next);
    const result = priceLadder(Number(next.floor), Number(next.ceiling), Number(next.step));
    onChange(result.ok ? result.prices : []);
  };
  const shown = ladder.ok ? ladder.prices : prices;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium">Price ladder</legend>
      <div className="grid grid-cols-3 gap-3">
        <NumberField label="Floor ($)" value={fields.floor} onChange={(floor) => update({ floor })} />
        <NumberField label="Ceiling ($)" value={fields.ceiling} onChange={(ceiling) => update({ ceiling })} />
        <NumberField label="Step ($)" value={fields.step} onChange={(step) => update({ step })} />
      </div>
      {ladder.ok ? (
        <p className="readout text-sm text-muted-foreground">{shown.map(formatPrice).join(" · ")}</p>
      ) : (
        <p role="alert" className="text-sm text-destructive">{ladder.error}</p>
      )}
    </fieldset>
  );
}
