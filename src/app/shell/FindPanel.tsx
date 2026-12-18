import { useCallback, useEffect, useState } from "react";
import type { TerminalId } from "../../models";
import { useTerminalViewport } from "../../features/terminal-surface";
import { CloseIcon, SearchIcon } from "../../shared/icons/Icon";
import "./FindPanel.css";

interface FindPanelProps {
  terminalId?: TerminalId;
}

export function FindPanel({ terminalId }: FindPanelProps) {
  const { search, clearSearch, isAlternateScreen } = useTerminalViewport();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ activeIndex: number; total: number } | null>(null);
  const isTuiMode = terminalId !== undefined && isAlternateScreen(terminalId);
  const isUnavailable = terminalId === undefined || isTuiMode;

  useEffect(() => {
    if (terminalId === undefined || !query || isTuiMode) {
      setResult(null);
      if (terminalId !== undefined) clearSearch(terminalId);
      return;
    }

    const timer = window.setTimeout(() => {
      setResult(search(terminalId, query, 0) ?? { activeIndex: -1, total: 0 });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [clearSearch, isTuiMode, query, search, terminalId]);

  useEffect(() => {
    return () => {
      if (terminalId !== undefined) clearSearch(terminalId);
    };
  }, [clearSearch, terminalId]);

  const move = useCallback(
    (direction: 1 | -1) => {
      if (terminalId === undefined || !query || isTuiMode) return;
      setResult(search(terminalId, query, direction) ?? { activeIndex: -1, total: 0 });
    },
    [isTuiMode, query, search, terminalId],
  );

  const clearQuery = useCallback(() => {
    setQuery("");
    if (terminalId !== undefined) clearSearch(terminalId);
  }, [clearSearch, terminalId]);

  const status = isTuiMode
    ? "Unavailable in TUI mode"
    : terminalId === undefined
      ? "No active terminal"
      : result === null
        ? "Type to search the active terminal"
        : result.total === 0
          ? "No matches"
          : `${result.activeIndex + 1} of ${result.total}`;

  return (
    <div className="find-panel">
      <div className="find-panel__intro">
        <span className="find-panel__eyebrow">Active terminal buffer</span>
        <p>Search the visible terminal and scrollback history.</p>
      </div>

      <div className={`find-panel__search${isUnavailable ? " find-panel__search--disabled" : ""}`}>
        <SearchIcon size={16} />
        <input
          type="search"
          value={query}
          placeholder={
            isTuiMode
              ? "Not available in TUI"
              : terminalId === undefined
                ? "No active terminal"
                : "Find text…"
          }
          aria-label="Find in active terminal"
          disabled={terminalId === undefined || isTuiMode}
          autoFocus
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              move(event.shiftKey ? -1 : 1);
            }
          }}
        />
        {query && !isTuiMode && (
          <button
            type="button"
            className="find-panel__clear"
            aria-label="Clear search"
            onClick={clearQuery}
          >
            <CloseIcon size={13} />
          </button>
        )}
      </div>

      <div className="find-panel__navigation">
        <button
          type="button"
          className="btn btn--secondary find-panel__nav-button"
          disabled={isTuiMode || !query || result?.total === 0}
          onClick={() => move(-1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn btn--secondary find-panel__nav-button"
          disabled={isTuiMode || !query || result?.total === 0}
          onClick={() => move(1)}
        >
          Next
        </button>
      </div>

      <div
        className={`find-panel__status${
          isUnavailable || result?.total === 0 ? " find-panel__status--muted" : ""
        }`}
        role="status"
      >
        {status}
      </div>

      <div className="find-panel__hint">
        <span>
          <kbd>Enter</kbd> next
        </span>
        <span>
          <kbd>Shift</kbd> + <kbd>Enter</kbd> previous
        </span>
      </div>
    </div>
  );
}
