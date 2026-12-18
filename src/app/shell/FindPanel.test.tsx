/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../models";
import { TerminalViewportProvider, useTerminalViewport } from "../../features/terminal-surface";
import { FindPanel } from "./FindPanel";

const terminalId = createTerminalId(7);
const defaultSearch = () => ({ activeIndex: 0, total: 2 });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Harness({
  isAlternate = false,
  onSearch = defaultSearch,
}: {
  isAlternate?: boolean;
  onSearch?: () => { activeIndex: number; total: number };
}) {
  const { register, reportAlternateScreen } = useTerminalViewport();

  useEffect(
    () =>
      register(terminalId, {
        getTopLine: () => 0,
        scrollToLine: () => undefined,
        scrollToBookmark: () => undefined,
        search: onSearch,
        clearSearch: () => undefined,
      }),
    [onSearch, register],
  );

  useEffect(() => {
    reportAlternateScreen(terminalId, isAlternate);
  }, [isAlternate, reportAlternateScreen]);

  return <FindPanel terminalId={terminalId} />;
}

describe("FindPanel", () => {
  it("shows a clear empty state when no terminal is active", () => {
    render(
      <TerminalViewportProvider>
        <FindPanel />
      </TerminalViewportProvider>,
    );

    const searchbox = screen.getByRole("searchbox", { name: "Find in active terminal" });
    expect((searchbox as HTMLInputElement).disabled).toBe(true);
    expect((searchbox as HTMLInputElement).placeholder).toBe("No active terminal");
    expect(screen.getByRole("status").textContent).toBe("No active terminal");
    expect(screen.getByText("Search the visible terminal and scrollback history.")).toBeTruthy();
  });

  it("searches the active terminal and reports match position", async () => {
    vi.useFakeTimers();
    const onSearch = vi.fn(() => ({ activeIndex: 0, total: 2 }));
    render(
      <TerminalViewportProvider>
        <Harness onSearch={onSearch} />
      </TerminalViewportProvider>,
    );

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "needle" } });
    await act(async () => {
      vi.advanceTimersByTime(120);
    });

    expect(onSearch).toHaveBeenCalledWith("needle", 0);
    expect(screen.getByRole("status").textContent).toBe("1 of 2");

    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(onSearch).toHaveBeenCalledWith("needle", 1);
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
