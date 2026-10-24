import { describe, expect, it } from "vitest";

import { scanHtml } from "./html-scan";

describe("scanHtml (T1.10)", () => {
  it("returns the page text one paragraph per block, without scripts, styles or the head", () => {
    const html =
      "<html><head><title> Launch  brief </title><style>p{}</style></head><body>" +
      "<h1>Kestrel</h1><p>Apex &amp; <b>Vireo</b> cost $219</p><script>var x = 1</script>" +
      "<ul><li>one<li>two</ul>a<br>b</body></html>";

    const scan = scanHtml(html);

    expect(scan.title).toBe("Launch  brief");
    expect(scan.text.split(/\n+/).filter(Boolean)).toEqual([
      "Kestrel",
      "Apex & Vireo cost $219",
      "one",
      "two",
      "a",
      "b",
    ]);
  });

  it("weighs the tree: elements, depth, depth sum and nodes (elements, text runs, comments)", () => {
    const scan = scanHtml("<div><p>a</p><!-- c --><p>b<i>c</i></p></div>");

    expect(scan.shape).toEqual({ depth: 3, elements: 4 });
    expect(scan.depthSum).toBe(1 + 2 + 2 + 3);
    expect(scan.nodes).toBe(4 + 3 + 1);
  });

  it("keeps a title that sits in the body out of the text, and reads only the first title", () => {
    const scan = scanHtml("<body><title>One</title><p>Text</p><title>Two</title></body>");

    expect(scan.title).toBe("One");
    expect(scan.text.trim()).toBe("Text");
  });

  it("returns null for a page without a title and an empty string for a page without text", () => {
    const scan = scanHtml("<div><script>x</script></div>");

    expect(scan.title).toBeNull();
    expect(scan.text).toBe("");
  });

  it("refuses more than the allowed comments", () => {
    const flood = "<!-- c -->".repeat(20_001);

    expect(() => scanHtml(flood)).toThrow(
      expect.objectContaining({ details: { reason: "corrupt_file" } }),
    );
  });
});
