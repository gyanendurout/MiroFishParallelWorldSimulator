"use client";

import { useCallback, useRef, useState, type RefCallback } from "react";

/** Width of an element, kept current with a ResizeObserver (SVG charts that lay out in pixels). */
export function useElementWidth<T extends HTMLElement>(): readonly [RefCallback<T>, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: T | null) => {
    observer.current?.disconnect();
    if (!node) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.current.observe(node);
  }, []);
  return [ref, width] as const;
}
