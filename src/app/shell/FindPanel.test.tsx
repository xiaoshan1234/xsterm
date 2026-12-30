/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTerminalId, type TerminalId } from "../../models";
import {
  TerminalViewportProvider,
  useTerminalViewport,
  type TerminalSearchMatch,
  type TerminalSearchResult,
} from "../../features/terminal-surface";
import { FindPanel } from "./FindPanel";

const terminalId = createTerminalId(7);
const searchMatches: TerminalSearchMatch[] = [
  {
    line: 3,
    column: 2,
    length: 6,
    preview: "needle one",
    textIndex: 0,
    context: [
      { line: 2, text: "first context" },
      { line: 3, text: "needle one" },
      { line: 4, text: "after match" },
    ],
  },
  {
    line: 8,
    column: 0,
    length: 6,
    preview: "needle two",
    textIndex: 0,
    context: [
      { line: 7, text: "second context" },
      { line: 8, text: "needle two" },
    ],
  },
];

function createSearchResult(activeIndex = 0): TerminalSearchResult {
  return { activeIndex, total: searchMatches.length, matches: searchMatches };
}

const defaultSearch = () => createSearchResult();
const defaultSelectSearchResult = (index: number) => createSearchResult(index);

function FindPanelHost({
  terminalId,
  initialQuery = "",
}: {
  terminalId?: TerminalId;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  return <FindPanel terminalId={terminalId} query={query} onQueryChange={setQuery} />;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Harness({
  isAlternate = false,
  onSearch = defaultSearch,
  onSelectResult = defaultSelectSearchResult,
  initialQuery = "",
}: {
  isAlternate?: boolean;
  onSearch?: () => TerminalSearchResult;
  onSelectResult?: (index: number) => TerminalSearchResult;
  initialQuery?: string;
}) {
  const { register, reportAlternateScreen } = useTerminalViewport();

  useEffect(
    () =>
      register(terminalId, {
        getTopLine: () => 0,
        scrollToLine: () => undefined,
        scrollToBookmark: () => undefined,
        search: onSearch,
        selectSearchResult: onSelectResult,
        clearSearch: () => undefined,
        replaceInput: () => true,
      }),
    [onSearch, onSelectResult, register],
  );

  useEffect(() => {
    reportAlternateScreen(terminalId, isAlternate);
  }, [isAlternate, reportAlternateScreen]);

  return <FindPanelHost terminalId={terminalId} initialQuery={initialQuery} />;
}

describe("FindPanel", () => {
  it("shows a clear empty state when no terminal is active", () => {
    render(
      <TerminalViewportProvider>
        <FindPanelHost />
      </TerminalViewportProvider>,
    );

    const searchbox = screen.getByRole("searchbox", { name: "Find in active terminal" });
    expect((searchbox as HTMLInputElement).disabled).toBe(true);
    expect((searchbox as HTMLInputElement).placeholder).toBe("No active terminal");
    expect(screen.getByRole("status").textContent).toBe("No active terminal");
    expect(screen.queryByText("Active terminal buffer")).toBeNull();
    expect(screen.queryByText("Search the visible terminal and scrollback history.")).toBeNull();
  });

  it("searches the active terminal and reports match position", async () => {
    vi.useFakeTimers();
    const onSearch = vi.fn(() => createSearchResult());
    const onSelectResult = vi.fn((index: number) => createSearchResult(index));
    render(
      <TerminalViewportProvider>
        <Harness onSearch={onSearch} onSelectResult={onSelectResult} />
      </TerminalViewportProvider>,
    );

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "needle" } });
    await act(async () => {
      vi.advanceTimersByTime(120);
    });

    expect(onSearch).toHaveBeenCalledWith("needle", 0);
    expect(screen.getByRole("status").textContent).toBe("1 of 2");
    const navigation = screen.getByRole("group", { name: "Match navigation" });
    expect(navigation).toBeTruthy();

    const results = screen.getByRole("list", { name: "Search results" });
    expect(results.nextElementSibling?.lastElementChild).toBe(navigation);
    const resultButtons = within(results).getAllByRole("button");
    expect(resultButtons).toHaveLength(2);
    expect(screen.getByText("first context")).toBeTruthy();
    expect(within(resultButtons[0]).getByText("needle")).toBeTruthy();

    await act(async () => {
      fireEvent.click(resultButtons[1]);
    });
    expect(onSelectResult).toHaveBeenCalledWith(1);
    const updatedResultButtons = within(
      screen.getByRole("list", { name: "Search results" }),
    ).getAllByRole("button");
    expect(updatedResultButtons[1].getAttribute("aria-current")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Next match" }));
    expect(onSearch).toHaveBeenLastCalledWith("needle", 1);

    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(onSearch).toHaveBeenCalledWith("needle", 1);
  });

  it("restores a persisted query without the typing debounce", async () => {
    vi.useFakeTimers();
    const onSearch = vi.fn(() => createSearchResult());
    render(
      <TerminalViewportProvider>
        <Harness onSearch={onSearch} initialQuery="needle" />
      </TerminalViewportProvider>,
    );

    await act(async () => {
      vi.advanceTimersByTime(0);
    });

    expect(onSearch).toHaveBeenCalledWith("needle", 0);
    expect(screen.getByRole("list", { name: "Search results" })).toBeTruthy();
  });

  it("disables search while the active terminal is in alternate-screen TUI mode", async () => {
    render(
      <TerminalViewportProvider>
        <Harness isAlternate />
      </TerminalViewportProvider>,
    );

    await waitFor(() =>
      expect((screen.getByRole("searchbox") as HTMLInputElement).disabled).toBe(true),
    );
    expect(screen.getByText("Unavailable in TUI mode")).toBeTruthy();
  });
});
