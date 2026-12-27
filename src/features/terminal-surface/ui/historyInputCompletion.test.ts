import { describe, expect, it } from "vitest";
import { buildHistoryInputReplacement } from "./historyInputCompletion";

describe("history input completion", () => {
  it("replaces the tracked input without executing it", () => {
    expect(buildHistoryInputReplacement("git st", "git status")).toBe(
      "\x7f\x7f\x7f\x7f\x7f\x7fgit status",
    );
    expect(buildHistoryInputReplacement("命令", "docker ps")).toBe("\x7f\x7fdocker ps");
  });
});
