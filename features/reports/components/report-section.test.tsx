// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReportSectionView, type SectionContext } from "./report-section";

afterEach(cleanup);

const entry = { anchor: "risks", number: 6, part: "section", sectionId: "risks", title: "Risks" };
const ctx = (onRetry: (id: string) => void) => ({ onRetry }) as unknown as SectionContext;
const section = (status: string) => ({ id: "risks", title: "Risks", status, attempts: 1, bodyMd: "", evidence: [], charts: [] });

describe("ReportSectionView states (UI §5.6)", () => {
  it("shows a failed section's own error and retries only that section", () => {
    const onRetry = vi.fn();
    render(<ReportSectionView entry={entry as never} section={section("failed") as never} ctx={ctx(onRetry)} />);

    expect(screen.getByText("This section could not be written.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Retry section" }));

    expect(onRetry).toHaveBeenCalledWith("risks");
  });

  it("shows no error for a section still being written", () => {
    render(<ReportSectionView entry={entry as never} section={section("writing") as never} ctx={ctx(() => {})} />);

    expect(screen.queryByText("This section could not be written.")).toBeNull();
  });
});
