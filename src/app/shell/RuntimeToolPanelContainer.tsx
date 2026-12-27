import { useCallback, useMemo } from "react";
import { useFileOpenAction } from "../application/fileOpening/useFileOpenAction";
import { DEFAULT_GROUP_ID, tmuxSessionKey } from "../../features/launch-config";
import type { LaunchConfigId } from "../../models";
import type { ShellModel } from "../application/shellModel/useShellModel";
import type { BookmarkItemViewData } from "./BookmarksPanel";
import { RuntimeToolPanel } from "./RuntimeToolPanel";
import type { RuntimeConfirmState, RuntimeDialog } from "./runtimeOverlayTypes";
import type { ToolId } from "./types";

interface RuntimeToolPanelContainerProps {
  model: ShellModel;
  activeTool: ToolId | null;
  findQuery: string;
  onFindQueryChange: (query: string) => void;
  onOpenDialog: (dialog: RuntimeDialog) => void;
  onRequestConfirm: (confirm: RuntimeConfirmState) => void;
  onError: (title: string, cause: unknown) => void;
  onInsertCommandNote: (command: string) => void;
}

export function RuntimeToolPanelContainer({
  model,
  activeTool,
  findQuery,
  onFindQueryChange,
  onOpenDialog,
  onRequestConfirm,
  onError,
  onInsertCommandNote,
}: RuntimeToolPanelContainerProps) {
  const openFile = useFileOpenAction();
  const {
    launchConfig,
    tmuxRuntime,
    workspaceLayout,
    activeWorkspace,
    terminalManagerGroups,
    tmuxManagerGroups,
    windowManagerItems,
    workspaceManagerItems,
    terminalRuntime,
    runtimeStatus,
  } = model;
  const { savedConfigs, removeConfig, toggleGroup, deleteGroup } = launchConfig;
  const { detachTmuxSession, openTmuxSessions } = tmuxRuntime;
  const {
    workspaces,
    savedWorkspaces,
    savedWindowConfigs,
    setActiveWorkspace,
    createWindowFromSavedConfig,
    createWindow,
    loadWindow,
    loadWorkspace,
    createEmptyWorkspace,
    deleteSavedWindow,
    deleteSavedWorkspace,
  } = workspaceLayout;

  const activeTerminal = useMemo(
    () =>
      runtimeStatus
        ? terminalRuntime.terminals.find((candidate) => candidate.id === runtimeStatus.terminalId)
        : undefined,
    [runtimeStatus, terminalRuntime.terminals],
  );

  const bookmarkItems = useMemo<BookmarkItemViewData[]>(() => {
    const bookmarks = activeTerminal?.bookmarks;
    if (!bookmarks) return [];
    return bookmarks.map((bookmark) => ({
      id: String(bookmark.line),
      line: bookmark.line,
      text: bookmark.text,
    }));
  }, [activeTerminal]);

  const onRemoveBookmark = useCallback(
    (line: number) => {
      if (activeTerminal) {
        terminalRuntime.removeBookmark(activeTerminal.id, line);
      }
    },
    [activeTerminal, terminalRuntime],
  );

  const onClearBookmarks = useCallback(() => {
    if (activeTerminal) {
      terminalRuntime.clearBookmarks(activeTerminal.id);
    }
  }, [activeTerminal, terminalRuntime]);

  const openConfig = (configId: string) => {
    createWindowFromSavedConfig(configId).catch((cause) =>
      onError("Unable to open saved configuration", cause),
    );
  };

  const openWorkspace = (configId: LaunchConfigId, isLoaded: boolean) => {
    if (isLoaded) {
      const loadedWorkspace = workspaces.find(
        (workspace) => workspace.savedWorkspaceId === configId,
      );
      if (loadedWorkspace) {
        setActiveWorkspace(loadedWorkspace.id);
        return;
      }
    }
    loadWorkspace(configId).catch((cause) => onError("Unable to load workspace", cause));
  };

  const detachTmuxConfig = (configId: string) => {
    const target = savedConfigs.find((config) => config.id === configId);
    if (target?.type !== "tmux-pane") return;
    const targetKey = tmuxSessionKey(target.config);
    const openSession = openTmuxSessions.find(
      (session) => session.configId === configId || tmuxSessionKey(session.config) === targetKey,
    );
    if (!openSession) return;
    void detachTmuxSession(openSession.controllerId).catch((cause) =>
      onError("Unable to detach tmux session", cause),
    );
  };

  return (
    <RuntimeToolPanel
      activeTool={activeTool}
      findQuery={findQuery}
      onFindQueryChange={onFindQueryChange}
      terminalManagerGroups={terminalManagerGroups}
      tmuxManagerGroups={tmuxManagerGroups}
      windowManagerItems={windowManagerItems}
      workspaceManagerItems={workspaceManagerItems}
      bookmarkItems={bookmarkItems}
      activeTerminalId={activeTerminal?.id}
      activeTerminalConfigId={activeTerminal?.configId}
      onOpenFile={openFile}
      onRemoveBookmark={onRemoveBookmark}
      onClearBookmarks={onClearBookmarks}
      onCreateTerminal={() =>
        onOpenDialog({
          kind: "create-terminal",
          initialTab: "local",
          groupId: DEFAULT_GROUP_ID,
        })
      }
      onCreateTmux={() => onOpenDialog({ kind: "create-tmux" })}
      onAttachTmux={() => onOpenDialog({ kind: "attach-tmux" })}
      onNewGroup={() => onOpenDialog({ kind: "new-group" })}
      onToggleGroup={toggleGroup}
      onEditGroup={(groupId) => onOpenDialog({ kind: "edit-group", groupId })}
      onDeleteGroup={(groupId) =>
        onRequestConfirm({
          title: "Delete terminal group?",
          message: "The group will be removed. Saved terminal configurations are kept.",
          confirmLabel: "Delete",
          action: () => deleteGroup(groupId),
        })
      }
      onOpenConfig={openConfig}
      onEditTerminalConfig={(configId) => {
        const config = savedConfigs.find((candidate) => candidate.id === configId);
        if (config?.type === "local" || config?.type === "ssh") {
          onOpenDialog({ kind: "edit-terminal", config });
        }
      }}
      onEditTmuxConfig={(configId) => {
        const config = savedConfigs.find((candidate) => candidate.id === configId);
        if (config?.type === "tmux-pane") {
          onOpenDialog({ kind: "edit-tmux", config });
        }
      }}
      onRemoveConfig={removeConfig}
      onDetachTmuxConfig={detachTmuxConfig}
      onCreateWindow={() => {
        if (activeWorkspace) {
          createWindow(activeWorkspace.id, undefined, undefined, undefined, "init");
        }
      }}
      onLoadWindow={(configId) => {
        if (activeWorkspace) {
          void loadWindow(configId, activeWorkspace.id).catch((cause) =>
            onError("Unable to load window", cause),
          );
        }
      }}
      onRenameWindow={(configId) => {
        const config = savedWindowConfigs.find((candidate) => candidate.id === configId);
        if (config) {
          onOpenDialog({
            kind: "rename-window",
            configId,
            defaultName: config.name,
          });
        }
      }}
      onDeleteWindow={(configId) =>
        onRequestConfirm({
          title: "Delete saved window?",
          message: "The saved window snapshot will be removed. Running panes stay open.",
          confirmLabel: "Delete",
          action: () => deleteSavedWindow(configId),
        })
      }
      onCreateWorkspace={() => createEmptyWorkspace()}
      onOpenWorkspace={openWorkspace}
      onRenameWorkspace={(configId) => {
        const config = savedWorkspaces.find((candidate) => candidate.id === configId);
        if (config) {
          onOpenDialog({
            kind: "rename-workspace",
            configId,
            defaultName: config.name,
          });
        }
      }}
      onDeleteWorkspace={(configId) =>
        onRequestConfirm({
          title: "Delete saved workspace?",
          message: "The saved workspace snapshot will be removed.",
          confirmLabel: "Delete",
          action: () => deleteSavedWorkspace(configId),
        })
      }
      onInsertCommandNote={onInsertCommandNote}
    />
  );
}
