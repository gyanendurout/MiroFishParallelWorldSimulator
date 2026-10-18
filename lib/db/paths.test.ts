import { describe, expect, it } from "vitest";

import { onDiskPath } from "./paths";

describe("onDiskPath", () => {
  it.each([
    ["./.data/pglite", "./.data/pglite"],
    ["file://./.data/pglite", "./.data/pglite"],
    ["file:///var/lib/pglite", "/var/lib/pglite"],
    ["file://", ""],
  ])("maps PGLITE_DIR=%s to the filesystem path %o", (pgliteDir, expected) => {
    expect(onDiskPath(pgliteDir)).toBe(expected);
  });

  it.each(["memory://", "idb://pws", "opfs-ahp://pws"])(
    "is null for %s, which is not stored on disk",
    (pgliteDir) => {
      expect(onDiskPath(pgliteDir)).toBeNull();
    },
  );
});
