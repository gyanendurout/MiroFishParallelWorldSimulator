import { Callout } from "@/components/shared/callout";

/** UI §11.4 pivot callout: the 2–4 things that would change the verdict. */
export function ChangeOurMind({ items }: { readonly items: readonly string[] }) {
  return (
    <Callout variant="pivot" title="What would change our mind" className="max-w-measure">
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Callout>
  );
}
