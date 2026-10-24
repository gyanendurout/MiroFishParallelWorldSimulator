// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { linkCitations } from "../citations";
import { ReportMarkdown } from "./report-markdown";

afterEach(cleanup);

const POST = "0192f1c4-aaaa-7bbb-8ccc-00000000ab12";
const show = (body: string, evidence: Parameters<typeof linkCitations>[1] = []) => {
  const { markdown, notes } = linkCitations(body, evidence);
  return render(<ReportMarkdown markdown={markdown} notes={notes} groupId="g1" />);
};

describe("ReportMarkdown (XSS safety, PD-21)", () => {
  it("renders a script tag as text, never as an element", () => {
    const { container } = show("Before <script>alert(1)</script> after");

    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>");
  });

  it("renders raw HTML elements as text too", () => {
    const { container } = show('<img src=x onerror="alert(1)"> and <b>bold</b>');

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("onerror");
  });

  it("does not render javascript: links as links", () => {
    const { container } = show("[click me](javascript:alert(1)) and [data](data:text/html,x)");

    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(screen.getByText("click me")).toBeTruthy();
  });

  it("keeps https links, hardened", () => {
    show("[docs](https://example.com/page)");

    const link = screen.getByRole("link", { name: "docs" });
    expect(link.getAttribute("href")).toBe("https://example.com/page");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("turns citations into links to the post in the baseline run", () => {
    show("Players balk [[P12]].", [{ ref: "P12", postId: POST, quote: null }]);

    const cite = screen.getByRole("link", { name: "Source 1: post ab12" });
    expect(cite.getAttribute("href")).toBe(`/runs/g1?replica=0&post=${POST}`);
  });

  it("never loads images", () => {
    const { container } = show("![alt text](https://evil.example/x.png)");

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("alt text");
  });
});
