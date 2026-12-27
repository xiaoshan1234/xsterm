import { useMemo } from "react";
import { CloseIcon, SearchIcon } from "../../../shared/icons/Icon";
import type { CommandHistoryEntry } from "../contracts";
import { useCommandNotes } from "../state/CommandNotesContext";
import { rankCommandHistoryEntries } from "../viewModels/historySearchViewModel";
import "./CommandHistoryPanel.css";

interface CommandHistoryPanelProps {
  onComplete: (command: string) => void;
}

export function CommandHistoryPanel({ onComplete }: CommandHistoryPanelProps) {
  const { history, clearHistory, historyQuery, setHistoryQuery } = useCommandNotes();
  const submittedCount = history.reduce((total, entry) => total + entry.useCount, 0);
  const normalizedQuery = historyQuery.trim();
  const isSearching = normalizedQuery.length > 0;
  const rankedEntries = useMemo(
    () => rankCommandHistoryEntries(history, historyQuery),
    [history, historyQuery],
  );

  return (
    <div className="command-history-panel">
      <header className="command-history-panel-header">
        <div className="command-history-panel-summary">
          <strong>
            {isSearching
              ? rankedEntries.length > 0
                ? "Best match"
                : "History search"
              : "Recent commands"}
          </strong>
          {isSearching ? (
            <span>
              {rankedEntries.length} {rankedEntries.length === 1 ? "match" : "matches"} for{" "}
              <code>{normalizedQuery}</code>
            </span>
          ) : (
            <span>
              {submittedCount} {submittedCount === 1 ? "run" : "runs"} across {history.length}{" "}
              {history.length === 1 ? "command" : "commands"}
            </span>
          )}
        </div>
        <button
          type="button"
          className="command-history-panel-clear"
          disabled={history.length === 0}
          onClick={clearHistory}
        >
          Clear
        </button>
      </header>

      <div className="command-history-panel-search">
        <span className="command-history-panel-search-icon" aria-hidden="true">
          <SearchIcon size={14} />
        </span>
        <input
          type="text"
          aria-label="Search command history"
          placeholder="Search history"
          autoComplete="off"
          spellCheck={false}
          value={historyQuery}
          onChange={(event) => setHistoryQuery(event.target.value)}
        />
        {historyQuery.length > 0 && (
          <button
            type="button"
            className="command-history-panel-search-clear"
            aria-label="Clear history search"
            title="Clear search"
            onClick={() => setHistoryQuery("")}
          >
            <CloseIcon size={11} />
          </button>
        )}
      </div>

      <div className="command-history-panel-scroll">
        {isSearching && rankedEntries.length === 0 ? (
          <p className="command-history-panel-empty">
            No history matches &ldquo;{normalizedQuery}&rdquo;.
          </p>
        ) : history.length === 0 ? (
          <p className="command-history-panel-empty">
            Commands submitted in terminal sessions will appear here automatically.
          </p>
        ) : (
          <div className="command-history-panel-list">
            {rankedEntries.map(({ entry }, index) => (
              <CommandHistoryRow
                key={entry.id}
                entry={entry}
                isBestMatch={isSearching && index === 0}
                onComplete={onComplete}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CommandHistoryRow({
  entry,
  isBestMatch,
  onComplete,
}: {
  entry: CommandHistoryEntry;
  isBestMatch: boolean;
  onComplete: (command: string) => void;
}) {
  const useCountLabel = `${entry.useCount} ${entry.useCount === 1 ? "run" : "runs"}`;
  return (
    <button
      type="button"
      className={`command-history-panel-row${
        isBestMatch ? " command-history-panel-row--best" : ""
      }`}
      aria-current={isBestMatch ? "true" : undefined}
      aria-label={`Complete command ${entry.command}`}
      title={`${entry.command}\nClick to complete the active terminal input\n${useCountLabel}`}
      onClick={() => onComplete(entry.command)}
    >
      <code>{entry.command}</code>
      {isBestMatch && <span className="command-history-panel-match">Best</span>}
      <span className="command-history-panel-count" title={useCountLabel}>
        {entry.useCount}×
      </span>
    </button>
  );
}
