/** @vitest-environment jsdom */

import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import type { Terminal as XTerm } from "@xterm/xterm";
import { describe, expect, it, vi } from "vitest";
import {
  CommandHistoryPanel,
  CommandNotesProvider,
  useCommandNotesState,
} from "../../command-notes";
import { createTerminalId } from "../../../models";
import { useCommandHistoryCapture } from "./useCommandHistoryCapture";

function createFakeTerminal() {
  let dataHandler: ((data: string) => void) | undefined;
  const term = {
    buffer: {
      active: {
        type: "normal",
      },
    },
    onData: (handler: (data: string) => void) => {
      dataHandler = handler;
      return { dispose: () => undefined };
    },
    onWriteParsed: () => ({ dispose: () => undefined }),
  };

  return {
    term: term as unknown as XTerm,
    sendInput: (data: string) => dataHandler?.(data),
  };
}

function LiveHistoryHarness({ term }: { term: XTerm }) {
  const commandNotes = useCommandNotesState();
  const termRef = useRef<XTerm | null>(term);

  useCommandHistoryCapture({
    termRef,
    terminalId: createTerminalId(1),
    isActive: true,
    isConnected: true,
    recordCommand: vi.fn(),
    reportCommandInput: (_terminalId, command, isReplaceable) =>
      commandNotes.value.syncHistoryInput(command, isReplaceable),
  });

  return (
    <CommandNotesProvider value={commandNotes.value}>
      <CommandHistoryPanel onComplete={vi.fn()} />
    </CommandNotesProvider>
  );
}

describe("terminal command history live sync", () => {
  it("mirrors terminal input into the History search box and clears on Enter", () => {
    const fakeTerminal = createFakeTerminal();
    render(<LiveHistoryHarness term={fakeTerminal.term} />);

    const search = screen.getByRole("textbox", {
      name: "Search command history",
    }) as HTMLInputElement;

    act(() => fakeTerminal.sendInput("\x1b[I"));
    act(() => fakeTerminal.sendInput("git sta"));
    expect(search.value).toBe("git sta");
    expect(screen.getByText("History search")).toBeTruthy();

    act(() => fakeTerminal.sendInput("\r"));
    expect(search.value).toBe("");
  });
});
