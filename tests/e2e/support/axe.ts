import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const TARGETS_PER_VIOLATION = 5;
const HTML_CHARS = 400;

/** NFR-18: zero serious or critical axe violations. Fix violations; never exclude app markup. */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  // Pages are dynamic (the root layout reads the CSP nonce), and Next 16 streams their metadata: <title> can land
  // after first paint, so wait for it rather than report a document-title violation that is only a race.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const serious = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => {
      // The selectors name the offending nodes, so a failure is fixable from the report alone.
      const targets = violation.nodes
        .slice(0, TARGETS_PER_VIOLATION)
        .map((node) => `${node.target.join(" ")} ${node.html.slice(0, HTML_CHARS)}`)
        .join(" | ");
      return `${violation.id}: ${violation.help} (${violation.nodes.length} nodes: ${targets})`;
    });
  expect(serious).toEqual([]);
}
