import { describe, expect, it } from "vitest";
import type { CommandHistoryEntry } from "../contracts";
import { rankCommandHistoryEntries } from "./historySearchViewModel";

function historyEntry(
  id: string,
  command: string,
  lastUsedAt: number,
  useCount = 1,
): CommandHistoryEntry {
  return { id, command, lastUsedAt, useCount };
}

describe("rankCommandHistoryEntries", () => {
  it("keeps recency order when the terminal input is empty", () => {
    const history = [historyEntry("one", "npm test", 30), historyEntry("two", "git status", 20)];

    expect(rankCommandHistoryEntries(history, "  ").map(({ entry }) => entry.id)).toEqual([
      "one",
      "two",
    ]);
  });

  it("ranks exact, prefix, token and fuzzy command matches", () => {
    const history = [
      historyEntry("push", "git push", 40),
      historyEntry("status", "git status", 30),
      historyEntry("test", "npm test", 20),
      historyEntry("short", "gs", 10),
    ];

    expect(rankCommandHistoryEntries(history, "git status")[0]?.entry.id).toBe("status");
    expect(rankCommandHistoryEntries(history, "git st")[0]?.entry.id).toBe("status");
    expect(rankCommandHistoryEntries(history, "gst")[0]?.entry.id).toBe("status");
    expect(rankCommandHistoryEntries(history, "npm")[0]?.entry.id).toBe("test");
  });

  it("returns no results when the typed command cannot match history", () => {
    expect(rankCommandHistoryEntries([historyEntry("status", "git status", 10)], "docker")).toEqual(
      [],
    );
  });
});
