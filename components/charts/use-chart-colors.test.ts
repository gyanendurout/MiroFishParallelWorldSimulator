// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { readChartColors } from "./use-chart-colors";

describe("readChartColors (canvas resolves scope tokens, UI §7.4)", () => {
  it("reads token values from the element's computed style", () => {
    const element = document.createElement("div");
    element.style.setProperty("--viz-axis", "oklch(0.44 0.03 252)");
    element.style.setProperty("--primary", "oklch(0.72 0.15 40)");
    element.style.setProperty("--viz-seq-3", "oklch(0.8 0.05 250)");
    document.body.append(element);

    const colors = readChartColors(element);

    expect(colors.axis).toBe("oklch(0.44 0.03 252)");
    expect(colors.signal).toBe("oklch(0.72 0.15 40)");
    expect(colors.seq[0]).toBe("oklch(0.8 0.05 250)");
    expect(colors.cat).toHaveLength(6);
  });
});
