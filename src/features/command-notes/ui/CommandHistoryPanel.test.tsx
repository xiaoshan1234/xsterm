/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandNotesProvider } from "../state/CommandNotesContext";
import { CommandHistoryPanel } from "./CommandHistoryPanel";

afterEach(cleanup);

describe("CommandHistoryPanel", () => {
  it("inserts a command and shows its execution count", () => {
    const onInsert = vi.fn();
    const clearHistory = vi.fn();
    render(
      <CommandNotesProvider
        value={{
          groups: [],
          notes: [],
          history: [{ id: "history-1", command: "git status", lastUsedAt: 10, useCount: 3 }],
          addNote: vi.fn(),
          removeNote: vi.fn(),
          moveNote: vi.fn(),
          addGroup: vi.fn(),
          removeGroup: vi.fn(),
          recordCommand: vi.fn(),
          clearHistory,
        }}
      >
        <CommandHistoryPanel onInsert={onInsert} />
      </CommandNotesProvider>,
    );

    expect(screen.getByText("3 runs across 1 command")).toBeTruthy();
    expect(screen.getByText("3×")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Insert command git status" }));
    expect(onInsert).toHaveBeenCalledWith("git status");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clearHistory).toHaveBeenCalledTimes(1);
  });
});
