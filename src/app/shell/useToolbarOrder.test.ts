import { describe, expect, it } from "vitest";
import { TOOL_ORDER } from "./types";
import { normalizeToolbarOrder } from "./useToolbarOrder";

describe("normalizeToolbarOrder", () => {
  it("keeps valid unique tools and appends any missing defaults", () => {
    expect(normalizeToolbarOrder(["bookmarks", "find", "bookmarks", "invalid"])).toEqual([
      "bookmarks",
      "find",
      ...TOOL_ORDER.filter((toolId) => toolId !== "bookmarks" && toolId !== "find"),
    ]);
  });

  it("restores the default order for invalid persisted values", () => {
    expect(normalizeToolbarOrder("invalid")).toEqual([...TOOL_ORDER]);
  });
});
