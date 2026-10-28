// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FeedEmpty } from "./live-feed";

afterEach(cleanup);

describe("FeedEmpty (UI §5.4 empty states of the stream)", () => {
  it("explains the quiet world before Day 1", () => {
    render(<FeedEmpty reason="before-day-1" platform="feed" onClear={() => {}} />);

    expect(screen.getByText("The world is quiet.")).toBeDefined();
    expect(screen.getByText("Posts appear after Day 1, usually within a minute.")).toBeDefined();
  });

  it("offers Clear filters when filters hide everything", () => {
    const onClear = vi.fn();
    render(<FeedEmpty reason="filtered" platform="feed" onClear={onClear} />);

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(onClear).toHaveBeenCalledOnce();
  });

  it("names the platform when nobody posted on it, without blaming filters", () => {
    render(<FeedEmpty reason="none-on-platform" platform="forum" onClear={() => {}} />);

    expect(screen.getByText("No forum threads in this replica.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });
});
