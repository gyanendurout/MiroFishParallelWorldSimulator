// @vitest-environment happy-dom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useMediaQuery, useMounted } from "./use-media-query";

describe("useMediaQuery", () => {
  it("is true for a matching query", () => {
    expect(renderHook(() => useMediaQuery("(min-width: 1px)")).result.current).toBe(true);
  });

  it("is false for a query that does not match", () => {
    expect(renderHook(() => useMediaQuery("(max-width: 1px)")).result.current).toBe(false);
  });
});

describe("useMounted", () => {
  it("is true once rendered on the client", () => {
    expect(renderHook(() => useMounted()).result.current).toBe(true);
  });
});
