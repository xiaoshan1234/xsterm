import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { TerminalId } from "../../../models";
import { BookmarkIcon, ChevronIcon, FileIcon, FolderIcon } from "../../../shared/icons/Icon";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { ContextMenu, type ContextMenuItem } from "../../../shared/ui/ContextMenu";
import { Dialog } from "../../../shared/ui/Dialog";
import { fileBrowserActions } from "../application/fileBrowserActions";
import type {
  DirectoryLoader,
  FileBrowserEntry,
  FileDirectoryListing,
  FileTransferMode,
  PathTransferrer,
} from "../contracts";
import { useFileBrowserBookmarks } from "../state/useFileBrowserBookmarks";
import "./FileBrowserPanel.css";

const DEFAULT_BOOKMARK_PANEL_HEIGHT = 180;
const MIN_BOOKMARK_PANEL_HEIGHT = 96;
const MAX_BOOKMARK_PANEL_HEIGHT = 320;
const OTHER_DESTINATION = "__other__";

interface FileBrowserPanelProps {
  terminalId?: TerminalId;
  bookmarkScopeId?: string;
  loadDirectory?: DirectoryLoader;
  onOpenFile?: (path: string) => Promise<void>;
  onCopyPath?: (path: string) => Promise<void>;
  onTransferPath?: PathTransferrer;
}

export function FileBrowserPanel({
  terminalId,
  bookmarkScopeId,
  loadDirectory = fileBrowserActions.listDirectory,
  onOpenFile,
  onCopyPath = fileBrowserActions.copyPath,
  onTransferPath = fileBrowserActions.transferPath,
}: FileBrowserPanelProps) {
  const [listing, setListing] = useState<FileDirectoryListing | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [openingFilePath, setOpeningFilePath] = useState<string | null>(null);
  const [bookmarkPanelHeight, setBookmarkPanelHeight] = useState(DEFAULT_BOOKMARK_PANEL_HEIGHT);
  const [transferRequest, setTransferRequest] = useState<{
    sourcePath: string;
    mode: FileTransferMode;
  } | null>(null);
  const requestSequenceRef = useRef(0);
  const bookmarkPanelHeightRef = useRef(bookmarkPanelHeight);
  bookmarkPanelHeightRef.current = bookmarkPanelHeight;
  const effectiveBookmarkScopeId =
    bookmarkScopeId ?? (terminalId === undefined ? undefined : `terminal:${terminalId}`);
  const { addBookmark, bookmarks, removeBookmark } =
    useFileBrowserBookmarks(effectiveBookmarkScopeId);
  const { start: startBookmarkPanelResize } = useDragResize({
    direction: "vertical",
    onDelta: ({ initialValue, delta }) => {
      setBookmarkPanelHeight(clampBookmarkPanelHeight(initialValue - delta));
    },
  });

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
        setSelectedPath(null);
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
    setSelectedPath(null);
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

  const handleCopyPath = async (path: string) => {
    setErrorMessage(null);
    try {
      await onCopyPath(path);
    } catch (cause) {
      setErrorMessage(toErrorMessage(cause));
    }
  };

  const handleTransfer = async (
    sourcePath: string,
    destinationDirectory: string,
    mode: FileTransferMode,
  ) => {
    if (terminalId === undefined) return;
    setErrorMessage(null);
    try {
      await onTransferPath(terminalId, sourcePath, destinationDirectory, mode);
      await openDirectory(listing?.path);
    } catch (cause) {
      setErrorMessage(toErrorMessage(cause));
    }
  };

  if (terminalId === undefined) {
    return <p className="file-browser-empty">No active pane.</p>;
  }

  const directoryContextItems: ContextMenuItem[] = listing
    ? [
        {
          id: "copy-directory-path",
          label: "Copy path",
          onClick: () => void handleCopyPath(listing.path),
        },
        {
          id: "bookmark-directory",
          label: bookmarks.includes(listing.path)
            ? "Current folder is bookmarked"
            : "Bookmark current folder",
          disabled: bookmarks.includes(listing.path),
          onClick: () => addBookmark(listing.path),
        },
      ]
    : [];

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
        <ContextMenu className="file-browser-list-menu" items={directoryContextItems}>
          {isLoading && !listing && <p className="file-browser-empty">Loading directory...</p>}
          {!isLoading && listing?.entries.length === 0 && (
            <p className="file-browser-empty">This directory is empty.</p>
          )}
          {listing?.entries.map((entry) => (
            <FileBrowserEntryRow
              key={entry.path}
              entry={entry}
              listing={listing}
              bookmarks={bookmarks}
              selectedPath={selectedPath}
              openingFilePath={openingFilePath}
              onSelect={() => setSelectedPath(entry.path)}
              onOpenDirectory={(path) => void openDirectory(path)}
              onOpenFile={(path) => void handleOpenFile(path)}
              onCopyPath={(path) => void handleCopyPath(path)}
              onRequestTransfer={(sourcePath, mode) => setTransferRequest({ sourcePath, mode })}
              onBookmark={addBookmark}
            />
          ))}
        </ContextMenu>
      </div>

      {listing?.isTruncated && (
        <p className="file-browser-notice">Only the first 5,000 entries are shown.</p>
      )}

      <div
        className="file-browser-bookmarks"
        role="region"
        aria-label="Folder bookmarks"
        style={{ height: `${bookmarkPanelHeight}px` }}
      >
        <div
          className="file-browser-bookmarks-resizer"
          role="separator"
          aria-label="Resize folder bookmarks"
          aria-orientation="horizontal"
          aria-valuemin={MIN_BOOKMARK_PANEL_HEIGHT}
          aria-valuemax={MAX_BOOKMARK_PANEL_HEIGHT}
          aria-valuenow={bookmarkPanelHeight}
          tabIndex={0}
          onMouseDown={(event) => startBookmarkPanelResize(bookmarkPanelHeightRef.current, event)}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setBookmarkPanelHeight((height) => clampBookmarkPanelHeight(height + 8));
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setBookmarkPanelHeight((height) => clampBookmarkPanelHeight(height - 8));
            }
          }}
        />
        <div className="file-browser-bookmarks-header">
          <span className="file-browser-bookmarks-title">
            <BookmarkIcon size={14} />
            <span>Folder bookmarks</span>
          </span>
          <button
            type="button"
            className="file-browser-bookmark-add"
            aria-label="Bookmark current folder"
            title="Bookmark current folder"
            disabled={!listing || bookmarks.includes(listing.path)}
            onClick={() => {
              if (listing) addBookmark(listing.path);
            }}
          >
            <span aria-hidden="true">+</span>
            <span>Bookmark</span>
          </button>
        </div>
        <div className="file-browser-bookmark-list">
          {bookmarks.length === 0 ? (
            <span className="file-browser-bookmarks-empty">No folder bookmarks</span>
          ) : (
            bookmarks.map((path) => (
              <ContextMenu
                key={path}
                className="file-browser-bookmark-menu"
                items={[
                  {
                    id: `remove-bookmark-${path}`,
                    label: "Remove bookmark",
                    danger: true,
                    onClick: () => removeBookmark(path),
                  },
                ]}
              >
                <button
                  type="button"
                  className="file-browser-bookmark"
                  title={path}
                  onClick={() => void openDirectory(path)}
                >
                  <FolderIcon size={15} />
                  <span className="file-browser-bookmark-copy">
                    <span className="file-browser-bookmark-name">{folderLabel(path)}</span>
                    <span className="file-browser-bookmark-path">{path}</span>
                  </span>
                </button>
              </ContextMenu>
            ))
          )}
        </div>
      </div>
      {transferRequest && (
        <FileTransferDialog
          key={`${transferRequest.mode}:${transferRequest.sourcePath}`}
          sourcePath={transferRequest.sourcePath}
          mode={transferRequest.mode}
          bookmarks={bookmarks}
          onClose={() => setTransferRequest(null)}
          onConfirm={(destinationDirectory) =>
            handleTransfer(transferRequest.sourcePath, destinationDirectory, transferRequest.mode)
          }
        />
      )}
    </div>
  );
}

interface FileTransferDialogProps {
  sourcePath: string;
  mode: FileTransferMode;
  bookmarks: readonly string[];
  onClose: () => void;
  onConfirm: (destinationDirectory: string) => Promise<void>;
}

function FileTransferDialog({
  sourcePath,
  mode,
  bookmarks,
  onClose,
  onConfirm,
}: FileTransferDialogProps) {
  const [destinationChoice, setDestinationChoice] = useState(bookmarks[0] ?? OTHER_DESTINATION);
  const [otherDirectory, setOtherDirectory] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const destinationDirectory =
    destinationChoice === OTHER_DESTINATION ? otherDirectory.trim() : destinationChoice;
  const actionLabel = mode === "copy" ? "Copy" : "Move";

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={`${actionLabel} to folder`}
      description={sourcePath}
      size="small"
      footer={
        <div className="dialog-footer-buttons">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="file-transfer-form"
            className="btn btn--primary"
            disabled={!destinationDirectory || isSubmitting}
          >
            {actionLabel}
          </button>
        </div>
      }
    >
      <form
        id="file-transfer-form"
        className="file-transfer-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (!destinationDirectory || isSubmitting) return;
          setIsSubmitting(true);
          void onConfirm(destinationDirectory).finally(() => {
            setIsSubmitting(false);
            onClose();
          });
        }}
      >
        <label className="file-transfer-field">
          <span>Destination folder</span>
          <span className="file-transfer-select">
            <select
              aria-label="Destination folder"
              value={destinationChoice}
              disabled={isSubmitting}
              onChange={(event) => setDestinationChoice(event.target.value)}
            >
              {bookmarks.length > 0 && (
                <optgroup label="Bookmarks">
                  {bookmarks.map((path) => (
                    <option key={path} value={path}>
                      {path}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value={OTHER_DESTINATION}>Other...</option>
            </select>
            <span className="file-transfer-select-chevron" aria-hidden="true">
              <ChevronIcon size={13} />
            </span>
          </span>
        </label>
        {destinationChoice === OTHER_DESTINATION && (
          <label className="file-transfer-field">
            <span>Other folder path</span>
            <input
              type="text"
              aria-label="Other destination folder"
              value={otherDirectory}
              placeholder="/path/to/folder"
              spellCheck={false}
              autoFocus
              disabled={isSubmitting}
              onChange={(event) => setOtherDirectory(event.target.value)}
            />
          </label>
        )}
      </form>
    </Dialog>
  );
}

interface FileBrowserEntryRowProps {
  entry: FileBrowserEntry;
  listing: FileDirectoryListing;
  bookmarks: readonly string[];
  selectedPath: string | null;
  openingFilePath: string | null;
  onSelect: () => void;
  onOpenDirectory: (path: string) => void;
  onOpenFile: (path: string) => void;
  onCopyPath: (path: string) => void;
  onRequestTransfer: (sourcePath: string, mode: FileTransferMode) => void;
  onBookmark: (path: string) => void;
}

function FileBrowserEntryRow({
  entry,
  listing,
  bookmarks,
  selectedPath,
  openingFilePath,
  onSelect,
  onOpenDirectory,
  onOpenFile,
  onCopyPath,
  onRequestTransfer,
  onBookmark,
}: FileBrowserEntryRowProps) {
  const isSelected = selectedPath === entry.path;
  const bookmarkPath = entry.isDirectory ? entry.path : listing.path;
  const isBookmarked = bookmarks.includes(bookmarkPath);
  const contextItems: ContextMenuItem[] = [
    {
      id: "copy-path",
      label: "Copy path",
      onClick: () => onCopyPath(entry.path),
    },
    {
      id: "add-bookmark",
      label: isBookmarked
        ? entry.isDirectory
          ? "Folder is bookmarked"
          : "Containing folder is bookmarked"
        : entry.isDirectory
          ? "Add folder to bookmarks"
          : "Bookmark containing folder",
      disabled: isBookmarked,
      onClick: () => onBookmark(bookmarkPath),
    },
    {
      id: "move-to",
      label: "Move to...",
      onClick: () => onRequestTransfer(entry.path, "move"),
    },
    {
      id: "copy-to",
      label: "Copy to...",
      onClick: () => onRequestTransfer(entry.path, "copy"),
    },
  ];

  const openEntry = () => {
    if (entry.isDirectory) {
      onOpenDirectory(entry.path);
    } else {
      onOpenFile(entry.path);
    }
  };

  return (
    <ContextMenu className="file-browser-row-menu" items={contextItems} onOpen={onSelect}>
      {entry.isDirectory ? (
        <button
          type="button"
          className={`file-browser-row file-browser-row--directory${
            isSelected ? " file-browser-row--selected" : ""
          }`}
          title={entry.path}
          onClick={onSelect}
          onDoubleClick={() => onOpenDirectory(entry.path)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onOpenDirectory(entry.path);
            }
          }}
        >
          <FolderIcon size={16} className="file-browser-row-icon" />
          <span className="file-browser-row-name">{entry.name}</span>
        </button>
      ) : (
        <button
          type="button"
          className={`file-browser-row file-browser-row--file${
            isSelected ? " file-browser-row--selected" : ""
          }`}
          title={`${entry.path} - Double-click to open`}
          aria-busy={openingFilePath === entry.path}
          onClick={onSelect}
          onDoubleClick={openEntry}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              openEntry();
            }
          }}
        >
          <FileIcon size={16} className="file-browser-row-icon" />
          <span className="file-browser-row-name">{entry.name}</span>
          {entry.size !== undefined && (
            <span className="file-browser-row-size">{formatFileSize(entry.size)}</span>
          )}
        </button>
      )}
    </ContextMenu>
  );
}

function folderLabel(path: string): string {
  const trimmedPath = path.replace(/[\\/]+$/, "");
  const parts = trimmedPath.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function clampBookmarkPanelHeight(height: number): number {
  return Math.min(
    MAX_BOOKMARK_PANEL_HEIGHT,
    Math.max(MIN_BOOKMARK_PANEL_HEIGHT, Math.round(height)),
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
