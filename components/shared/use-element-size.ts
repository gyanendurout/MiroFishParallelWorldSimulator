"use client";

import { useCallback, useRef, useState, type RefCallback } from "react";

export type ElementSize = Readonly<{ width: number; height: number }>;

/** Width and height of an element, kept current with a ResizeObserver (canvas charts that size in pixels). */
export function useElementSize<T extends HTMLElement>(): readonly [RefCallback<T>, ElementSize] {
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: T | null) => {
    observer.current?.disconnect();
    if (!node) return;
    observer.current = new ResizeObserver(([entry]) =>
      setSize({ width: entry?.contentRect.width ?? 0, height: entry?.contentRect.height ?? 0 }),
    );
    observer.current.observe(node);
  }, []);
  return [ref, size] as const;
}
