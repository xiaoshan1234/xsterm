import { describe, expect, it } from "vitest";
import { collectVtLineSearchMatches } from "./terminalSearch";

describe("collectVtLineSearchMatches", () => {
  it("finds every occurrence with physical line numbers and context", () => {
    const matches = collectVtLineSearchMatches(
      ["first", "  Needle one", "middle needle needle", "last"],
      "needle",
    );

    expect(matches).toHaveLength(3);
    expect(matches[0]).toMatchObject({
      line: 1,
      column: 2,
      length: 6,
      preview: "Needle one",
      textIndex: 0,
      context: [
        { line: 0, text: "first" },
        { line: 1, text: "Needle one" },
        { line: 2, text: "middle needle needle" },
      ],
    });
    expect(matches[1]).toMatchObject({ line: 2, column: 7, textIndex: 7 });
    expect(matches[2]).toMatchObject({ line: 2, column: 14, textIndex: 14 });
  });

  it("returns no matches for an empty query", () => {
    expect(collectVtLineSearchMatches(["anything"], "")).toEqual([]);
  });
});
