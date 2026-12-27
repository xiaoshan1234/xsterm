import { describe, expect, it } from "vitest";
import {
  createDefaultTextSenderTab,
  ensureDefaultTextSenderTab,
  getNextTextSenderTabNumber,
  getSenderIntervalMs,
  normalizeSenderRate,
  splitTextForSender,
  upsertDefaultTextSenderTab,
} from "./textSenderViewModel";

describe("textSenderViewModel", () => {
  it("terminates line-mode chunks with a terminal Enter carriage return", () => {
    expect(splitTextForSender("first\nsecond\n", "line")).toEqual(["first\r", "second\r"]);
    expect(splitTextForSender("first\n\nsecond", "line")).toEqual(["first\r", "\r", "second\r"]);
    expect(splitTextForSender("first\r\nsecond", "line")).toEqual(["first\r", "second\r"]);
  });

  it("splits character mode by Unicode code point and converts newlines to Enter", () => {
    expect(splitTextForSender("a😀\r\n", "character")).toEqual(["a", "😀", "\r"]);
  });

  it("normalizes sender rates and derives the interval", () => {
    expect(normalizeSenderRate(0)).toBe(1);
    expect(normalizeSenderRate(2000)).toBe(1000);
    expect(getSenderIntervalMs(50)).toBe(20);
  });

  it("derives the next tab number from persisted sender tabs", () => {
    expect(
      getNextTextSenderTabNumber([
        { id: "sender-tab-2", title: "Tab 2", text: "" },
        { id: "sender-tab-9", title: "Tab 9", text: "" },
      ]),
    ).toBe(10);
    expect(
      getNextTextSenderTabNumber([
        { id: "custom-a", title: "A", text: "" },
        { id: "custom-b", title: "B", text: "" },
      ]),
    ).toBe(1);
  });

  it("keeps a permanent default sender tab and replaces its command", () => {
    const initial = [createDefaultTextSenderTab()];
    const withNote = upsertDefaultTextSenderTab(initial, "git status");
    expect(withNote).toEqual([{ id: "sender-default", title: "default", text: "git status" }]);

    expect(upsertDefaultTextSenderTab(withNote, "git pull")).toEqual([
      { id: "sender-default", title: "default", text: "git pull" },
    ]);
    expect(
      ensureDefaultTextSenderTab([{ id: "sender-tab-2", title: "Tab 2", text: "manual" }]),
    ).toEqual([
      { id: "sender-default", title: "default", text: "" },
      { id: "sender-tab-2", title: "Tab 2", text: "manual" },
    ]);
  });
});
