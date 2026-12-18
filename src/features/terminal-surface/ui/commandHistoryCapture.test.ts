import { describe, expect, it } from "vitest";
import {
  consumeTerminalCommandInput,
  createCommandInputCaptureState,
} from "./commandHistoryCapture";

describe("command history input capture", () => {
  it("captures typed commands with basic line editing", () => {
    let state = createCommandInputCaptureState();
    ({ state } = consumeTerminalCommandInput(state, "git statux"));
    ({ state } = consumeTerminalCommandInput(state, "\x7f"));
    const result = consumeTerminalCommandInput(state, "s\r");

    expect(result.submittedCommands).toEqual(["git status"]);
    expect(result.state).toEqual({ lineText: "", isCapturing: true });
  });

  it("ignores interrupted input and cursor-edited shell history", () => {
    let state = createCommandInputCaptureState();
    ({ state } = consumeTerminalCommandInput(state, "secret"));
    ({ state } = consumeTerminalCommandInput(state, "\x03"));
    expect(consumeTerminalCommandInput(state, "ls\r").submittedCommands).toEqual(["ls"]);

    state = createCommandInputCaptureState();
    ({ state } = consumeTerminalCommandInput(state, "\x1b[A"));
    expect(consumeTerminalCommandInput(state, "\r").submittedCommands).toEqual([]);
  });
});
