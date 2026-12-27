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
    const reportCommandInput = vi.fn();
    renderHook(() =>
      useCommandHistoryCapture({
        termRef: { current: fakeTerminal.term },
        terminalId: createTerminalId(3),
        isActive: true,
        isConnected: true,
        recordCommand,
        reportCommandInput,
      }),
    );

    act(() => {
      fakeTerminal.sendInput("git status");
    });
    expect(reportCommandInput).toHaveBeenLastCalledWith(createTerminalId(3), "git status", true);

    act(() => {
      fakeTerminal.sendInput("\r");
      fakeTerminal.notifyWriteParsed();
    });

    expect(recordCommand).toHaveBeenCalledWith(createTerminalId(3), "git status");
    expect(reportCommandInput).toHaveBeenLastCalledWith(createTerminalId(3), "", true);
  });

  it("does not record hidden password-style input", () => {
    vi.useFakeTimers();
    const fakeTerminal = createFakeTerminal("Password:");
    const recordCommand = vi.fn();
    const reportCommandInput = vi.fn();
    renderHook(() =>
      useCommandHistoryCapture({
        termRef: { current: fakeTerminal.term },
        terminalId: createTerminalId(4),
        isActive: true,
        isConnected: true,
        recordCommand,
        reportCommandInput,
      }),
    );

    act(() => {
      fakeTerminal.sendInput("secret\r");
      vi.advanceTimersByTime(1000);
    });

    expect(recordCommand).not.toHaveBeenCalled();
  });

  it("records the full command after a direct History completion", () => {
    const fakeTerminal = createFakeTerminal("PS C:\\work> c");
    const recordCommand = vi.fn();
    const { result } = renderHook(() =>
      useCommandHistoryCapture({
        termRef: { current: fakeTerminal.term },
        terminalId: createTerminalId(6),
        isActive: true,
        isConnected: true,
        recordCommand,
        reportCommandInput: vi.fn(),
      }),
    );

    act(() => {
      fakeTerminal.setLineText("PS C:\\work> git status");
      result.current.syncCompletedInput("git status");
      fakeTerminal.sendInput("\r");
    });

    expect(recordCommand).toHaveBeenCalledWith(createTerminalId(6), "git status");
  });

  it("reports live input even before the active-pane flag catches up", () => {
    const fakeTerminal = createFakeTerminal("PS C:\\work>");
    const reportCommandInput = vi.fn();
    renderHook(() =>
      useCommandHistoryCapture({
        termRef: { current: fakeTerminal.term },
        terminalId: createTerminalId(5),
        isActive: false,
        isConnected: true,
        recordCommand: vi.fn(),
        reportCommandInput: reportCommandInput,
      }),
    );

    act(() => fakeTerminal.sendInput("git"));

    expect(reportCommandInput).toHaveBeenLastCalledWith(createTerminalId(5), "git", true);
  });
});
