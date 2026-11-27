/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import { Terminal } from "@xterm/xterm";
import { createTerminalId } from "../../../models";
import { refreshTui } from "./refreshTui";

const terminalId = createTerminalId(7);
const terminals: Terminal[] = [];

afterEach(() => {
  for (const terminal of terminals.splice(0)) terminal.dispose();
});

function createTerminal(): Terminal {
  const terminal = new Terminal({ cols: 40, rows: 6 });
  terminals.push(terminal);
  return terminal;
}

function write(terminal: Terminal, text: string): Promise<void> {
  return new Promise((resolve) => terminal.write(text, resolve));
}

describe("refreshTui", () => {
  it("replays an authoritative tmux snapshot", async () => {
    const terminal = createTerminal();
    await write(terminal, "stale");
    const capturePane = vi.fn(async () => "fresh\r\nscreen");
    const resize = vi.fn(async () => undefined);

    const result = await refreshTui(terminal, terminalId, {
      isTmux: true,
      capturePane,
      resize,
    });

    expect(result).toBe("snapshot");
    expect(capturePane).toHaveBeenCalledWith(terminalId, 2000);
    expect(terminal.buffer.active.getLine(0)?.translateToString(true)).toBe("fresh");
    expect(resize).not.toHaveBeenCalled();
  });

  it("forces an alternate-screen TUI to repaint through a resize nudge", async () => {
    const terminal = createTerminal();
    await write(terminal, "\u001b[?1049h\u001b[2J\u001b[HOLD");
    const resize = vi.fn(async () => undefined);

    const result = await refreshTui(terminal, terminalId, {
      isTmux: false,
      capturePane: vi.fn(async () => ""),
      resize,
      redrawDelayMs: 0,
    });

    expect(result).toBe("redraw");
    expect(resize).toHaveBeenNthCalledWith(1, terminalId, 5, 40);
    expect(resize).toHaveBeenNthCalledWith(2, terminalId, 6, 40);
  });

  it("only refreshes painting for a normal main-screen buffer", async () => {
    const terminal = createTerminal();
    await write(terminal, "keep this");
    const resize = vi.fn(async () => undefined);

    const result = await refreshTui(terminal, terminalId, {
      isTmux: false,
      capturePane: vi.fn(async () => ""),
      resize,
    });

    expect(result).toBe("refresh");
    expect(resize).not.toHaveBeenCalled();
    expect(terminal.buffer.active.getLine(0)?.translateToString(true)).toBe("keep this");
  });
});
