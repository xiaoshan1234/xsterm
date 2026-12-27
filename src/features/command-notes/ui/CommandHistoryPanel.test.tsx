/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandNotesProvider } from "../state/CommandNotesContext";
import { CommandHistoryPanel } from "./CommandHistoryPanel";

afterEach(cleanup);

function renderHistoryPanel(options: {
  history?: {
    id: string;
    command: string;
    lastUsedAt: number;
    useCount: number;
  }[];
  historyQuery?: string;
  onComplete?: (command: string) => void;
  setHistoryQuery?: (query: string) => void;
  clearHistory?: () => void;
}) {
  const {
    history = [],
    historyQuery = "",
    onComplete = vi.fn(),
    setHistoryQuery = vi.fn(),
    clearHistory = vi.fn(),
  } = options;

  render(
    <CommandNotesProvider
      value={{
        groups: [],
        notes: [],
        history,
        historyQuery,
        historyInputText: historyQuery,
        historyInputReplaceable: true,
        setHistoryQuery,
        syncHistoryInput: vi.fn(),
        addNote: vi.fn(),
        removeNote: vi.fn(),
        moveNote: vi.fn(),
        addGroup: vi.fn(),
        removeGroup: vi.fn(),
        recordCommand: vi.fn(),
        clearHistory,
      }}
    >
      <CommandHistoryPanel onComplete={onComplete} />
    </CommandNotesProvider>,
  );

  return { onComplete, setHistoryQuery, clearHistory };
}

describe("CommandHistoryPanel", () => {
  it("completes the active terminal input from a direct click", () => {
    const onComplete = vi.fn();
    const clearHistory = vi.fn();
    renderHistoryPanel({
      history: [{ id: "history-1", command: "git status", lastUsedAt: 10, useCount: 3 }],
      onComplete,
      clearHistory,
    });

    expect(screen.getByText("3 runs across 1 command")).toBeTruthy();
    expect(screen.getByText("3×")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Complete command git status" }));
    expect(onComplete).toHaveBeenCalledWith("git status");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clearHistory).toHaveBeenCalledTimes(1);
  });

  it("ranks and highlights the best history match without keyboard picker UI", () => {
    const setHistoryQuery = vi.fn();
    renderHistoryPanel({
      history: [
        { id: "push", command: "git push", lastUsedAt: 30, useCount: 1 },
        { id: "status", command: "git status", lastUsedAt: 20, useCount: 1 },
        { id: "test", command: "npm test", lastUsedAt: 10, useCount: 1 },
      ],
      historyQuery: "git st",
      setHistoryQuery,
    });

    expect(screen.getByText("Best match")).toBeTruthy();
    expect(screen.getByText(/match for/)).toBeTruthy();
    const row = screen.getByRole("button", { name: "Complete command git status" });
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(row.classList.contains("command-history-panel-row--best")).toBe(true);
    expect(screen.queryByRole("button", { name: "Complete command git push" })).toBeNull();
    expect(screen.queryByText("History picker")).toBeNull();
    expect(screen.queryByText("Selected")).toBeNull();

    const search = screen.getByRole("textbox", { name: "Search command history" });
    expect((search as HTMLInputElement).value).toBe("git st");
    fireEvent.change(search, { target: { value: "npm" } });
    expect(setHistoryQuery).toHaveBeenCalledWith("npm");

    fireEvent.click(screen.getByRole("button", { name: "Clear history search" }));
    expect(setHistoryQuery).toHaveBeenLastCalledWith("");
  });

  it("shows the live search state before any history has been recorded", () => {
    renderHistoryPanel({ historyQuery: "git st" });

    expect(screen.getByText("History search")).toBeTruthy();
    expect(screen.getByText(/No history matches/)).toBeTruthy();
  });
});
