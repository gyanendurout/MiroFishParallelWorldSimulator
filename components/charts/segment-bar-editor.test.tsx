// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SegmentBarEditor } from "./segment-bar-editor";

const SEGMENTS = [
  { key: "club", name: "Club players", share: 34, slot: 1 },
  { key: "rec", name: "Recreational", share: 28, slot: 2 },
  { key: "coach", name: "Coaches", share: 14, slot: 3 },
  { key: "value", name: "Value seekers", share: 24, slot: 4 },
];

afterEach(cleanup);

describe("SegmentBarEditor (UI §5.3, §9.3)", () => {
  it("names each boundary and both sides of it", () => {
    render(<SegmentBarEditor segments={SEGMENTS} onChange={vi.fn()} label="Shares" />);

    const sliders = screen.getAllByRole("slider");

    expect(sliders).toHaveLength(3);
    expect(sliders[0]?.getAttribute("aria-label")).toBe(
      "Boundary between Club players and Recreational",
    );
    expect(sliders[0]?.getAttribute("aria-valuetext")).toBe("Club players 34%, Recreational 28%");
    expect(screen.getByText("Total 100%")).toBeTruthy();
  });

  it("moves 1% with the arrows and 5% with Shift", () => {
    const onChange = vi.fn();
    render(<SegmentBarEditor segments={SEGMENTS} onChange={onChange} label="Shares" />);
    const [first, , last] = screen.getAllByRole("slider");

    fireEvent.keyDown(first as HTMLElement, { key: "ArrowRight" });
    fireEvent.keyDown(last as HTMLElement, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(first as HTMLElement, { key: "Enter" });

    expect(onChange.mock.calls).toEqual([[[35, 27, 14, 24]], [[34, 28, 9, 29]]]);
  });
});
