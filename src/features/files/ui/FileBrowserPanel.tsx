import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { TerminalId } from "../../../models";
import { FileIcon, FolderIcon } from "../../../shared/icons/Icon";
import { fileBrowserActions } from "../application/fileBrowserActions";
import type { DirectoryLoader, FileDirectoryListing } from "../contracts";
import "./FileBrowserPanel.css";

interface FileBrowserPanelProps {
  terminalId?: TerminalId;
  loadDirectory?: DirectoryLoader;
  onOpenFile?: (path: string) => Promise<void>;
}

export function FileBrowserPanel({
  terminalId,
  loadDirectory = fileBrowserActions.listDirectory,
  onOpenFile,
}: FileBrowserPanelProps) {
  const [listing, setListing] = useState<FileDirectoryListing | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [openingFilePath, setOpeningFilePath] = useState<string | null>(null);
  const requestSequenceRef = useRef(0);

  const openDirectory = useCallback(
    async (path?: string) => {
      if (terminalId === undefined) return;
      const requestSequence = ++requestSequenceRef.current;
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const nextListing = await loadDirectory(terminalId, path);
        if (requestSequence !== requestSequenceRef.current) return;
        setListing(nextListing);
        setPathInput(nextListing.path);
      } catch (cause) {
        if (requestSequence !== requestSequenceRef.current) return;
        setErrorMessage(toErrorMessage(cause));
      } finally {
        if (requestSequence === requestSequenceRef.current) {
          setIsLoading(false);
        }
      }
    },
    [loadDirectory, terminalId],
  );

  useEffect(() => {
    setListing(null);
    setPathInput("");
    setErrorMessage(null);
    void openDirectory();
  }, [openDirectory]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const selectedPath = pathInput.trim();
    void openDirectory(selectedPath || undefined);
  };

  const handleOpenFile = async (path: string) => {
    if (!onOpenFile || openingFilePath !== null) return;
    setOpeningFilePath(path);
    setErrorMessage(null);
    try {
      await onOpenFile(path);
    } catch (cause) {
      setErrorMessage(toErrorMessage(cause));
    } finally {
      setOpeningFilePath(null);
    }
  };

  if (terminalId === undefined) {
    return <p className="file-browser-empty">No active pane.</p>;
  }

  return (
    <div className="file-browser">
      <div className="file-browser-navigation">
        <button
          type="button"
          className="file-browser-icon-button"
          aria-label="Parent directory"
          title="Parent directory"
          disabled={!listing?.parentPath || isLoading}
          onClick={() => {
            if (listing?.parentPath) void openDirectory(listing.parentPath);
          }}
        >
          ↑
        </button>
        <form className="file-browser-path-form" onSubmit={handleSubmit}>
          <input
            className="file-browser-path-input"
            aria-label="Directory path"
            value={pathInput}
            placeholder="Directory path"
            spellCheck={false}
            disabled={isLoading}
            onChange={(event) => setPathInput(event.target.value)}
          />
          <button type="submit" className="file-browser-go" disabled={isLoading}>
            Go
          </button>
        </form>
        <button
          type="button"
          className="file-browser-icon-button"
          aria-label="Refresh directory"
          title="Refresh"
          disabled={isLoading}
          onClick={() => void openDirectory(listing?.path)}
        >
          ↻
        </button>
      </div>

      {errorMessage && (
        <div className="file-browser-error" role="alert">
          {errorMessage}
        </div>
      )}

      {listing && (
        <div className="file-browser-summary">
          <span className={`file-browser-protocol file-browser-protocol--${listing.protocol}`}>
            {listing.protocol === "sftp" ? "SFTP" : "LOCAL"}
          </span>
          <span>
            {listing.entries.length} {listing.entries.length === 1 ? "item" : "items"}
          </span>
        </div>
      )}

      <div className="file-browser-list" aria-busy={isLoading}>
        {isLoading && !listing && <p className="file-browser-empty">Loading directory…</p>}
        {!isLoading && listing?.entries.length === 0 && (
          <p className="file-browser-empty">This directory is empty.</p>
        )}
        {listing?.entries.map((entry) =>
          entry.isDirectory ? (
            <button
              key={entry.path}
              type="button"
              className="file-browser-row file-browser-row--directory"
              title={entry.path}
              onClick={() => void openDirectory(entry.path)}
            >
              <FolderIcon size={16} className="file-browser-row-icon" />
              <span className="file-browser-row-name">{entry.name}</span>
            </button>
          ) : (
            <button
              key={entry.path}
              type="button"
              className={`file-browser-row file-browser-row--file${
                selectedFilePath === entry.path ? " file-browser-row--selected" : ""
              }`}
              title={onOpenFile ? `${entry.path} — Double-click to open` : entry.path}
              aria-busy={openingFilePath === entry.path}
              onClick={() => setSelectedFilePath(entry.path)}
              onDoubleClick={() => void handleOpenFile(entry.path)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleOpenFile(entry.path);
                }
              }}
            >
              <FileIcon size={16} className="file-browser-row-icon" />
              <span className="file-browser-row-name">{entry.name}</span>
              {entry.size !== undefined && (
                <span className="file-browser-row-size">{formatFileSize(entry.size)}</span>
              )}
            </button>
          ),
        )}
      </div>

      {listing?.isTruncated && (
        <p className="file-browser-notice">Only the first 5,000 entries are shown.</p>
      )}
    </div>
  );
}

function toErrorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return typeof cause === "string" ? cause : "Unable to read this directory.";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}
