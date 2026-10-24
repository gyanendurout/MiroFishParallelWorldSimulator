import { describe, expect, it } from "vitest";

import { chatErrorKind, lastUserText, messageText, pickAgents, suggestionsFor, toUiMessages } from "./chat-model";

describe("transcript to useChat messages (R28, R26)", () => {
  it("maps agent turns to assistant text messages", () => {
    expect(
      toUiMessages([
        { id: "t1", role: "user", text: "Why wait?" },
        { id: "t2", role: "agent", text: "A demo day first." },
      ]),
    ).toEqual([
      { id: "t1", role: "user", parts: [{ type: "text", text: "Why wait?" }] },
      { id: "t2", role: "assistant", parts: [{ type: "text", text: "A demo day first." }] },
    ]);
  });

  it("sends only the newest user text", () => {
    const messages = [
      { role: "user", parts: [{ type: "text", text: "First" }] },
      { role: "assistant", parts: [{ type: "text", text: "Answer" }] },
      { role: "user", parts: [{ type: "text", text: "  Second  " }] },
    ];

    expect(lastUserText(messages)).toBe("Second");
    expect(lastUserText([])).toBe("");
  });

  it("ignores non-text parts", () => {
    const parts = [{ type: "step-start" }, { type: "text", text: "Hi" }];

    expect(messageText({ role: "assistant", parts })).toBe("Hi");
  });

  it("suggests price questions when the run varies the price", () => {
    expect(suggestionsFor({ price: 219 })[0]).toBe("What would make you buy at $219?");
    expect(suggestionsFor({})).toHaveLength(3);
  });
});

describe("pickAgents (FR-INT-01)", () => {
  const agents = [
    { id: "a", name: "Dana Ruiz", handle: "@dinkdana", segmentId: "COMP", baseline: { sentiment: 0.3 } },
    { id: "b", name: "Lee Park", handle: "@leep", segmentId: "VALUE", baseline: { sentiment: -0.4 } },
    { id: "c", name: "Ana Silva", handle: "@ana", segmentId: "COMP", baseline: { sentiment: -0.1 } },
  ];
  const ids = (filters: Parameters<typeof pickAgents>[1]) =>
    pickAgents(agents, filters).map((agent) => agent.id);

  it("filters by segment and sorts by stance", () => {
    expect(ids({ query: "", segment: "COMP", sort: "stance-asc" })).toEqual(["c", "a"]);
    expect(ids({ query: "", segment: null, sort: "stance-desc" })).toEqual(["a", "c", "b"]);
  });

  it("searches names and handles, with or without @", () => {
    expect(ids({ query: "@dink", segment: null, sort: "name" })).toEqual(["a"]);
    expect(ids({ query: "lee", segment: null, sort: "name" })).toEqual(["b"]);
  });

  it("sorts by name", () => {
    expect(ids({ query: "", segment: null, sort: "name" })).toEqual(["c", "a", "b"]);
  });
});

describe("chatErrorKind (API §4.1)", () => {
  it("separates a reached limit from every other failure", () => {
    expect(chatErrorKind({ ok: false, error: { code: "LIMIT_EXCEEDED", message: "40 questions" } })).toBe("limit");
    expect(chatErrorKind({ ok: false, error: { code: "UPSTREAM_AI", message: "provider says no: key sk-123" } })).toBe("generic");
    expect(chatErrorKind(null)).toBe("generic");
    expect(chatErrorKind("oops")).toBe("generic");
  });
});
