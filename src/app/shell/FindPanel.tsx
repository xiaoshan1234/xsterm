import { useCallback, useEffect, useRef, useState } from "react";
import type { TerminalId } from "../../models";
import { useTerminalViewport, type TerminalSearchResult } from "../../features/terminal-surface";
import { ChevronIcon, CloseIcon, SearchIcon } from "../../shared/icons/Icon";
import "./FindPanel.css";

const EMPTY_SEARCH_RESULT: TerminalSearchResult = {
  activeIndex: -1,
  total: 0,
  matches: [],
};

interface FindPanelProps {
  terminalId?: TerminalId;
  query: string;
  onQueryChange: (query: string) => void;
}

export function FindPanel({ terminalId, query, onQueryChange }: FindPanelProps) {
  const { search, selectSearchResult, clearSearch, isAlternateScreen } = useTerminalViewport();
  const [result, setResult] = useState<TerminalSearchResult | null>(null);
  const activeResultRef = useRef<HTMLButtonElement>(null);
  const restoreImmediatelyRef = useRef(query.length > 0);
  const isTuiMode = terminalId !== undefined && isAlternateScreen(terminalId);
  const isUnavailable = terminalId === undefined || isTuiMode;

  useEffect(() => {
    if (terminalId === undefined || !query || isTuiMode) {
      setResult(null);
      if (terminalId !== undefined) clearSearch(terminalId);
      return;
    }

    setResult(null);
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        void Promise.resolve(search(terminalId, query, 0)).then((nextResult) => {
          if (!cancelled) {
            setResult(nextResult ?? EMPTY_SEARCH_RESULT);
          }
        });
      },
      restoreImmediatelyRef.current ? 0 : 120,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [clearSearch, isTuiMode, query, search, terminalId]);

  useEffect(() => {
    return () => {
      if (terminalId !== undefined) clearSearch(terminalId);
    };
  }, [clearSearch, terminalId]);

  useEffect(() => {
    activeResultRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [result]);

  const move = useCallback(
    (direction: 1 | -1) => {
      if (terminalId === undefined || !query || isTuiMode) return;
      void Promise.resolve(search(terminalId, query, direction)).then((nextResult) => {
        setResult(nextResult ?? EMPTY_SEARCH_RESULT);
      });
    },
    [isTuiMode, query, search, terminalId],
  );

  const selectResult = useCallback(
    (index: number) => {
      if (terminalId === undefined) return;
      void Promise.resolve(selectSearchResult(terminalId, index)).then((nextResult) => {
        setResult(nextResult ?? EMPTY_SEARCH_RESULT);
      });
    },
    [selectSearchResult, terminalId],
  );

  const clearQuery = useCallback(() => {
    restoreImmediatelyRef.current = false;
    onQueryChange("");
    if (terminalId !== undefined) clearSearch(terminalId);
  }, [clearSearch, onQueryChange, terminalId]);

  const status = isTuiMode
    ? "Unavailable in TUI mode"
    : terminalId === undefined
      ? "No active terminal"
      : result === null
        ? "Type to search the active terminal"
        : result.total === 0
          ? "No matches"
          : `${result.activeIndex + 1} of ${result.total}`;
  const hasMatches = !isUnavailable && result !== null && result.total > 0;

  return (
    <div className="find-panel">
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
          onChange={(event) => {
            restoreImmediatelyRef.current = false;
            onQueryChange(event.target.value);
          }}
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

      <div
        className={`find-panel__status${
          hasMatches ? " find-panel__status--match" : " find-panel__status--muted"
        }`}
        role="status"
      >
        {status}
      </div>

      {result !== null && result.matches.length > 0 && (
        <ul className="find-panel__results" aria-label="Search results">
          {result.matches.map((match, index) => {
            const isActive = index === result.activeIndex;
            return (
              <li key={`${match.line}:${match.column}:${index}`}>
                <button
                  ref={isActive ? activeResultRef : undefined}
                  type="button"
                  className={`find-panel__result${isActive ? " find-panel__result--active" : ""}`}
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => selectResult(index)}
                >
                  <span className="find-panel__result-context">
                    {match.context.map((contextLine) => {
                      const isMatchLine = contextLine.line === match.line;
                      const snippet = isMatchLine
                        ? getMatchLineSnippet(contextLine.text, query, match.textIndex)
                        : null;
                      return (
                        <span
                          key={contextLine.line}
                          className={`find-panel__result-line${
                            isMatchLine ? " find-panel__result-line--match" : ""
                          }`}
                        >
                          <span className="find-panel__result-line-number" aria-hidden="true">
                            {contextLine.line + 1}
                          </span>
                          <span
                            className="find-panel__result-line-text"
                            title={contextLine.text || undefined}
                          >
                            {snippet ? (
                              <>
                                <span>{snippet.before}</span>
                                {snippet.match && <mark>{snippet.match}</mark>}
                                <span>{snippet.after}</span>
                              </>
                            ) : (
                              contextLine.text || " "
                            )}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="find-panel__footer">
        <div className="find-panel__navigation" role="group" aria-label="Match navigation">
          <button
            type="button"
            className="btn btn--secondary find-panel__nav-button"
            disabled={isTuiMode || !query || result?.total === 0}
            aria-label="Previous match"
            title="Previous match (Shift+Enter)"
            onClick={() => move(-1)}
          >
            <span className="find-panel__nav-icon" aria-hidden="true">
              <ChevronIcon size={15} />
            </span>
          </button>
          <button
            type="button"
            className="btn btn--secondary find-panel__nav-button"
            disabled={isTuiMode || !query || result?.total === 0}
            aria-label="Next match"
            title="Next match (Enter)"
            onClick={() => move(1)}
          >
            <span className="find-panel__nav-icon" aria-hidden="true">
              <ChevronIcon size={15} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface MatchLineSnippet {
  before: string;
  match: string;
  after: string;
}

function getMatchLineSnippet(
  text: string,
  query: string,
  expectedMatchIndex: number,
): MatchLineSnippet {
  const hasExpectedMatch =
    expectedMatchIndex >= 0 && expectedMatchIndex + query.length <= text.length;
  const matchIndex = hasExpectedMatch
    ? expectedMatchIndex
    : text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (matchIndex < 0) {
    const clipped = text.length > 48 ? `${text.slice(0, 48)}…` : text;
    return { before: clipped, match: "", after: "" };
  }

  const start = Math.max(0, matchIndex - 18);
  const end = Math.min(text.length, matchIndex + query.length + 26);
  return {
    before: `${start > 0 ? "…" : ""}${text.slice(start, matchIndex)}`,
    match: text.slice(matchIndex, matchIndex + query.length),
    after: `${text.slice(matchIndex + query.length, end)}${end < text.length ? "…" : ""}`,
  };
}
