import type { CommandHistoryEntry } from "../contracts";
import { useCommandNotes } from "../state/CommandNotesContext";
import "./CommandHistoryPanel.css";

interface CommandHistoryPanelProps {
  onInsert: (command: string) => void;
}

export function CommandHistoryPanel({ onInsert }: CommandHistoryPanelProps) {
  const { history, clearHistory } = useCommandNotes();
  const submittedCount = history.reduce((total, entry) => total + entry.useCount, 0);

  return (
    <div className="command-history-panel">
      <header className="command-history-panel-header">
        <div className="command-history-panel-summary">
          <strong>Recent commands</strong>
          <span>
            {submittedCount} {submittedCount === 1 ? "run" : "runs"} across {history.length}{" "}
            {history.length === 1 ? "command" : "commands"}
          </span>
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

      <div className="command-history-panel-scroll">
        {history.length === 0 ? (
          <p className="command-history-panel-empty">
            Commands submitted in terminal sessions will appear here automatically.
          </p>
        ) : (
          <div className="command-history-panel-list">
            {history.map((entry) => (
              <CommandHistoryRow key={entry.id} entry={entry} onInsert={onInsert} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CommandHistoryRow({
  entry,
  onInsert,
}: {
  entry: CommandHistoryEntry;
  onInsert: (command: string) => void;
}) {
  const useCountLabel = `${entry.useCount} ${entry.useCount === 1 ? "run" : "runs"}`;
  return (
    <button
      type="button"
      className="command-history-panel-row"
      aria-label={`Insert command ${entry.command}`}
      title={`${entry.command}\n${useCountLabel}`}
      onClick={() => onInsert(entry.command)}
    >
      <code>{entry.command}</code>
      <span className="command-history-panel-count" title={useCountLabel}>
        {entry.useCount}×
      </span>
    </button>
  );
}
