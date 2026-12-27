import type { ToolId } from "./types";
import type { TerminalId } from "../../models";
import { CommandNotesPanel } from "../../features/command-notes";
import { FileBrowserPanel } from "../../features/files";
import type { SessionFileOpener } from "../../features/file-opening";
import type { TerminalManagerGroupViewData } from "../../features/terminal";
import type { TmuxManagerGroupViewData } from "../../features/tmux";
import type {
  WindowManagerItemViewData,
  WorkspaceManagerItemViewData,
} from "../../features/workspace";
import { TerminalManagerPanel } from "../../features/terminal";
import { TmuxManagerPanel } from "../../features/tmux";
import { WindowManagerPanel, WorkspaceManagerPanel } from "../../features/workspace";
import { BookmarksPanel, type BookmarkItemViewData } from "./BookmarksPanel";
import { FindPanel } from "./FindPanel";

interface RuntimeToolPanelProps {
  activeTool: ToolId | null;
  findQuery: string;
  onFindQueryChange: (query: string) => void;
  terminalManagerGroups: readonly TerminalManagerGroupViewData[];
  tmuxManagerGroups: readonly TmuxManagerGroupViewData[];
  windowManagerItems: readonly WindowManagerItemViewData[];
  workspaceManagerItems: readonly WorkspaceManagerItemViewData[];
  bookmarkItems: readonly BookmarkItemViewData[];
  activeTerminalId?: TerminalId;
  activeTerminalConfigId?: string;
  onOpenFile: SessionFileOpener;
  onRemoveBookmark: (line: number) => void;
  onClearBookmarks: () => void;
  onCreateTerminal: () => void;
  onCreateTmux: () => void;
  onAttachTmux: () => void;
  onNewGroup: () => void;
  onToggleGroup: (id: number) => void;
  onEditGroup: (id: number) => void;
  onDeleteGroup: (id: number) => void;
  onOpenConfig: (configId: string) => void;
  onEditTerminalConfig: (configId: string) => void;
  onEditTmuxConfig: (configId: string) => void;
  onRemoveConfig: (configId: string) => void;
  onDetachTmuxConfig: (configId: string) => void;
  onCreateWindow: () => void;
  onLoadWindow: (configId: LaunchConfigId) => void;
  onRenameWindow: (configId: LaunchConfigId) => void;
  onDeleteWindow: (configId: LaunchConfigId) => void;
  onCreateWorkspace: () => void;
  onOpenWorkspace: (configId: LaunchConfigId, isLoaded: boolean) => void;
  onRenameWorkspace: (configId: LaunchConfigId) => void;
  onDeleteWorkspace: (configId: LaunchConfigId) => void;
  onInsertCommandNote: (command: string) => void;
}

export function RuntimeToolPanel({
  activeTool,
  findQuery,
  onFindQueryChange,
  terminalManagerGroups,
  tmuxManagerGroups,
  windowManagerItems,
  workspaceManagerItems,
  bookmarkItems,
  activeTerminalId,
  activeTerminalConfigId,
  onOpenFile,
  onRemoveBookmark,
  onClearBookmarks,
  onCreateTerminal,
  onCreateTmux,
  onAttachTmux,
  onNewGroup,
  onToggleGroup,
  onEditGroup,
  onDeleteGroup,
  onOpenConfig,
  onEditTerminalConfig,
  onEditTmuxConfig,
  onRemoveConfig,
  onDetachTmuxConfig,
  onCreateWindow,
  onLoadWindow,
  onRenameWindow,
  onDeleteWindow,
  onCreateWorkspace,
  onOpenWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onInsertCommandNote,
}: RuntimeToolPanelProps) {
  switch (activeTool) {
    case "files":
      return (
        <FileBrowserPanel
          terminalId={activeTerminalId}
          bookmarkScopeId={activeTerminalConfigId}
          onOpenFile={
            activeTerminalId === undefined
              ? undefined
              : (path) => onOpenFile(activeTerminalId, path)
          }
        />
      );
    case "command-notes":
      return <CommandNotesPanel onInsert={onInsertCommandNote} />;
    case "find":
      return (
        <FindPanel
          terminalId={activeTerminalId}
          query={findQuery}
          onQueryChange={onFindQueryChange}
        />
      );
    case "terminal-manager":
      return (
        <TerminalManagerPanel
          groups={terminalManagerGroups}
          onNewTerminal={onCreateTerminal}
          onNewGroup={onNewGroup}
          onToggleGroup={onToggleGroup}
          onEditGroup={onEditGroup}
          onDeleteGroup={onDeleteGroup}
          onOpenConfig={onOpenConfig}
          onEditConfig={onEditTerminalConfig}
          onRemoveConfig={onRemoveConfig}
        />
      );
    case "tmux-manager":
      return (
        <TmuxManagerPanel
          groups={tmuxManagerGroups}
          onCreateTmux={onCreateTmux}
          onNewTmux={onAttachTmux}
          onOpenConfig={onOpenConfig}
          onEditConfig={onEditTmuxConfig}
          onRemoveConfig={onRemoveConfig}
          onDetachConfig={onDetachTmuxConfig}
        />
      );
    case "window-manager":
      return (
        <WindowManagerPanel
          items={windowManagerItems}
          onNewWindow={onCreateWindow}
          onLoad={onLoadWindow}
          onRename={onRenameWindow}
          onDelete={onDeleteWindow}
        />
      );
    case "workspace-manager":
      return (
        <WorkspaceManagerPanel
          items={workspaceManagerItems}
          onNewWorkspace={onCreateWorkspace}
          onOpen={onOpenWorkspace}
          onRename={onRenameWorkspace}
          onDelete={onDeleteWorkspace}
        />
      );
    case "bookmarks":
      return (
        <BookmarksPanel
          terminalId={activeTerminalId}
          items={bookmarkItems}
          onRemove={onRemoveBookmark}
          onClear={onClearBookmarks}
        />
      );
    default:
      return null;
  }
}
import type { LaunchConfigId } from "../../models";
