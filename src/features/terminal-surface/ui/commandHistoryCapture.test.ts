import { describe, expect, it } from "vitest";
import {
  consumeTerminalCommandInput,
  consumeTerminalCommandSearchInput,
  createCommandInputCaptureState,
  createCommandSearchInputState,
  linesContainCommand,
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

  it("tracks live search input through focus and bracketed-paste sequences", () => {
    let state = createCommandSearchInputState();
    state = consumeTerminalCommandSearchInput(state, "git sta");
    state = consumeTerminalCommandSearchInput(state, "\x7f");
    state = consumeTerminalCommandSearchInput(state, "\x1b[I");
    state = consumeTerminalCommandSearchInput(state, "\x1b[200~atus\x1b[201~");

    expect(state).toEqual({ lineText: "git status", isReplaceable: true });
    expect(consumeTerminalCommandSearchInput(state, "\r")).toEqual({
      lineText: "",
      isReplaceable: true,
    });

    const editedLine = consumeTerminalCommandSearchInput(state, "\x1b[A");
    expect(editedLine).toEqual({ lineText: "", isReplaceable: false });
    expect(consumeTerminalCommandSearchInput(editedLine, "npm")).toEqual({
      lineText: "npm",
      isReplaceable: false,
    });
  });

  it("finds echoed commands in scrollback even after the prompt scrolls away", () => {
    expect(
      linesContainCommand(
        ["dev@host:~$ git status", "On branch main", "nothing to commit"],
        "git status",
      ),
    ).toBe(true);
    expect(linesContainCommand(["git st", "atus --short"], "git status --short")).toBe(true);
    expect(linesContainCommand(["nothing to commit"], "git status")).toBe(false);
  });
});
