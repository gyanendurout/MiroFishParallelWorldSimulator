"use client";

import { useEffect, useState } from "react";

/** TOC scrollspy (UI §5.6): the last heading that crossed the top 30% of the viewport is current. */
export function useScrollspy(anchors: readonly string[]): string | null {
  const [current, setCurrent] = useState<string | null>(anchors[0] ?? null);
  const key = anchors.join("|");
  useEffect(() => {
    const targets = key.split("|").flatMap((id) => {
      const element = document.getElementById(id);
      return element ? [element] : [];
    });
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).toSorted((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setCurrent(visible[0].target.id);
      },
      { rootMargin: "0px 0px -70% 0px" },
    );
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [key]);
  return current;
}
