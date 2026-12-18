/** @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import type { Terminal as XTerm } from "@xterm/xterm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../../models";
import { useCommandHistoryCapture } from "./useCommandHistoryCapture";

afterEach(() => {
  vi.useRealTimers();
});

function createFakeTerminal(initialLineText: string) {
  let lineText = initialLineText;
  let dataHandler: ((data: string) => void) | undefined;
  const writeParsedHandlers = new Set<() => void>();
  const term = {
    buffer: {
      active: {
        type: "normal",
        baseY: 0,
        cursorY: 0,
        length: 1,
        getLine: (line: number) =>
          line === 0
            ? {
                translateToString: () => lineText,
              }
            : undefined,
      },
    },
    onData: (handler: (data: string) => void) => {
      dataHandler = handler;
      return { dispose: () => undefined };
    },
    onWriteParsed: (handler: () => void) => {
      writeParsedHandlers.add(handler);
      return { dispose: () => writeParsedHandlers.delete(handler) };
    },
  };

  return {
    term: term as unknown as XTerm,
    setLineText: (value: string) => {
      lineText = value;
    },
    sendInput: (data: string) => dataHandler?.(data),
    notifyWriteParsed: () => writeParsedHandlers.forEach((handler) => handler()),
  };
}

describe("useCommandHistoryCapture", () => {
  it("records an echoed command after Enter", () => {
    const fakeTerminal = createFakeTerminal("PS C:\\work> git status");
    const recordCommand = vi.fn();
    renderHook(() =>
      useCommandHistoryCapture({
        termRef: { current: fakeTerminal.term },
        terminalId: createTerminalId(3),
        isActive: true,
        isConnected: true,
        recordCommand,
      }),
    );

    act(() => {
      fakeTerminal.sendInput("git status\r");
      fakeTerminal.notifyWriteParsed();
    });

    expect(recordCommand).toHaveBeenCalledWith(createTerminalId(3), "git status");
  });

  it("does not record hidden password-style input", () => {
    vi.useFakeTimers();
    const fakeTerminal = createFakeTerminal("Password:");
    const recordCommand = vi.fn();
    renderHook(() =>
      useCommandHistoryCapture({
        termRef: { current: fakeTerminal.term },
        terminalId: createTerminalId(4),
        isActive: true,
        isConnected: true,
        recordCommand,
      }),
    );

    act(() => {
      fakeTerminal.sendInput("secret\r");
      vi.advanceTimersByTime(1000);
    });

    expect(recordCommand).not.toHaveBeenCalled();
  });
});
