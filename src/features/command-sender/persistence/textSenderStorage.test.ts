import { describe, expect, it } from "vitest";
import {
  TEXT_SENDER_STATE_SCHEMA_VERSION,
  createDefaultTextSenderState,
  parseTextSenderState,
} from "./textSenderStorage";

describe("parseTextSenderState", () => {
  it("creates a default sender tab when no state has been saved", () => {
    expect(parseTextSenderState(undefined)).toEqual(createDefaultTextSenderState());
  });

  it("restores tab text and the active tab without trimming content", () => {
    const savedState = {
      version: TEXT_SENDER_STATE_SCHEMA_VERSION,
      activeTabId: "sender-tab-4",
      tabs: [
        { id: "sender-tab-2", title: "Deploy commands", text: " npm test\nnpm run build\n" },
        { id: "sender-tab-4", title: "Notes", text: "  keep leading space" },
      ],
    };

    expect(parseTextSenderState(savedState)).toEqual({
      ...savedState,
      tabs: [{ id: "sender-default", title: "default", text: "" }, ...savedState.tabs],
    });
  });

  it("ignores invalid and duplicate tabs and repairs an invalid active tab", () => {
    expect(
      parseTextSenderState({
        version: TEXT_SENDER_STATE_SCHEMA_VERSION,
        activeTabId: "missing",
        tabs: [
          { id: "", title: "Invalid", text: "ignored" },
          { id: "sender-tab-1", title: "", text: "line 1" },
          { id: "sender-tab-1", title: "Duplicate", text: "ignored" },
          { id: "sender-tab-2", title: "Second", text: 42 },
          "invalid",
        ],
      }),
    ).toEqual({
      version: TEXT_SENDER_STATE_SCHEMA_VERSION,
      activeTabId: "sender-default",
      tabs: [
        { id: "sender-default", title: "default", text: "" },
        { id: "sender-tab-1", title: "Tab 1", text: "line 1" },
        { id: "sender-tab-2", title: "Second", text: "" },
      ],
    });
  });

  it("rejects incompatible sender persistence versions", () => {
    expect(() => parseTextSenderState({ version: 2, tabs: [] })).toThrow(
      "Unsupported sender persistence data",
    );
    expect(() => parseTextSenderState({ version: 1 })).toThrow("Invalid sender persistence data");
  });
});
