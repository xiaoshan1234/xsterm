import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_GROUP_ID } from "../../features/launch-config";
import { AppShell, type AppShellProps } from "./AppShell";
import { useTerminalRuntime } from "../../features/terminal";
import { TerminalViewportProvider, useTerminalViewport } from "../../features/terminal-surface";
import { GlobalTextSender, type TextSenderInsertRequest } from "../../features/command-sender";
import { BOTTOM_AREA_TABS, TOOL_TITLES } from "./types";
import { RuntimeOverlays } from "./RuntimeOverlays";
import { useKeybindingDispatcher } from "../application/keybindings";
import { useShellModel } from "../application/shellModel/useShellModel";
import { RuntimeTerminalSurfacePortsProvider } from "../application/terminalSurface/TerminalSurfacePortsProvider";
import { RuntimeToolPanelContainer } from "./RuntimeToolPanelContainer";
import { RuntimeNavBarContainer } from "./RuntimeNavBarContainer";
import { RuntimeMainArea } from "./RuntimeMainArea";
import { useRuntimeTextSender } from "./useRuntimeTextSender";
import { ApplicationFeedbackProvider } from "../../shared/ui/ApplicationFeedbackContext";
import { useApplicationPersistenceStatus } from "../application/assembly";
import { useRuntimeOverlayController } from "./useRuntimeOverlayController";
import { useRuntimeShellUiState } from "./useRuntimeShellUiState";
import { BookmarkNavigationProvider } from "./bookmarkNavigation";
import { HistoryIcon, GitBranchIcon } from "../../shared/icons/Icon";
import { CommandHistoryPanel } from "../../features/command-notes";
import { GitTreePanel } from "../../features/git-tree";
import { RightSidebar } from "./RightSidebar";
import { useFileOpenAction } from "../application/fileOpening/useFileOpenAction";
import { BottomTerminalPanel } from "./BottomTerminalPanel";

type RuntimeAppShellProps = Omit<
  AppShellProps,
  "bookmarkCount" | "bookmarkIndex" | "onPrevBookmark" | "onNextBookmark" | "rightSidebar"
> & {
  onInsertCommandNote: (command: string) => void;
};

function RuntimeAppShell(props: RuntimeAppShellProps) {
  const { onInsertCommandNote, ...appShellProps } = props;
  const openFile = useFileOpenAction();
  const { terminals } = useTerminalRuntime();
  const viewport = useTerminalViewport();
  const { runtimeStatus } = props;
  const isTuiMode = runtimeStatus !== null && viewport.isAlternateScreen(runtimeStatus.terminalId);
  const isFindDisabled = runtimeStatus === null || isTuiMode;
  const [currentBookmarkIndex, setCurrentBookmarkIndex] = useState(0);

  const sortedBookmarks = useMemo(() => {
    if (!runtimeStatus) return [];
    const terminal = terminals.find((candidate) => candidate.id === runtimeStatus.terminalId);
    return terminal?.bookmarks ? [...terminal.bookmarks].sort((a, b) => a.line - b.line) : [];
  }, [runtimeStatus, terminals]);

  const currentLine = useMemo(
    () => (currentBookmarkIndex > 0 ? sortedBookmarks[currentBookmarkIndex - 1]?.line : undefined),
    [currentBookmarkIndex, sortedBookmarks],
  );

  useEffect(() => {
    setCurrentBookmarkIndex(0);
  }, [runtimeStatus?.terminalId]);

  const onPrevBookmark = useCallback(() => {
    if (!runtimeStatus || sortedBookmarks.length === 0) return;
    const top = viewport.getTopLine(runtimeStatus.terminalId) ?? 0;
    let target = sortedBookmarks[sortedBookmarks.length - 1];
    let targetIndex = sortedBookmarks.length - 1;
    for (let index = sortedBookmarks.length - 1; index >= 0; index--) {
      if (sortedBookmarks[index].line < top) {
        target = sortedBookmarks[index];
        targetIndex = index;
        break;
      }
    }
    viewport.scrollToBookmark(runtimeStatus.terminalId, target);
    setCurrentBookmarkIndex(targetIndex + 1);
  }, [sortedBookmarks, runtimeStatus, viewport]);

  const onNextBookmark = useCallback(() => {
    if (!runtimeStatus || sortedBookmarks.length === 0) return;
    const top = viewport.getTopLine(runtimeStatus.terminalId) ?? 0;
    let target = sortedBookmarks[0];
    let targetIndex = 0;
    for (let index = 0; index < sortedBookmarks.length; index++) {
      if (sortedBookmarks[index].line > top) {
        target = sortedBookmarks[index];
        targetIndex = index;
        break;
      }
    }
    viewport.scrollToBookmark(runtimeStatus.terminalId, target);
    setCurrentBookmarkIndex(targetIndex + 1);
  }, [sortedBookmarks, runtimeStatus, viewport]);

  const jumpToBookmark = useCallback(
    (line: number, text: string) => {
      if (!runtimeStatus) return;
      viewport.scrollToBookmark(runtimeStatus.terminalId, { line, text });
      const index = sortedBookmarks.findIndex((bookmark) => bookmark.line === line);
      setCurrentBookmarkIndex(index >= 0 ? index + 1 : 0);
    },
    [runtimeStatus, sortedBookmarks, viewport],
  );

  return (
    <BookmarkNavigationProvider value={{ currentLine, jumpTo: jumpToBookmark }}>
      <AppShell
        {...appShellProps}
        rightSidebar={
          <RightSidebar
            panels={[
              {
                id: "command-history",
                label: "History",
                icon: <HistoryIcon size={15} />,
                content: <CommandHistoryPanel onInsert={onInsertCommandNote} />,
              },
              {
                id: "git-tree",
                label: "Git",
                icon: <GitBranchIcon size={15} />,
                content: (
                  <GitTreePanel
                    terminalId={runtimeStatus?.terminalId}
                    onOpenFile={
                      runtimeStatus ? (path) => openFile(runtimeStatus.terminalId, path) : undefined
                    }
                  />
                ),
              },
            ]}
          />
        }
        disabledTools={isFindDisabled ? ["find"] : []}
        disabledToolReason={
          isFindDisabled
            ? {
                find:
                  runtimeStatus === null
                    ? "Find requires an active terminal"
                    : "Find is unavailable in TUI mode",
              }
            : undefined
        }
        bookmarkCount={sortedBookmarks.length}
        bookmarkIndex={Math.min(currentBookmarkIndex, sortedBookmarks.length)}
        onPrevBookmark={onPrevBookmark}
        onNextBookmark={onNextBookmark}
      />
    </BookmarkNavigationProvider>
  );
}

export function AppShellRuntime() {
  const shellModel = useShellModel();
  const { saveError, clearSaveError } = useApplicationPersistenceStatus();
  const { terminalRuntime, workspaceLayout, activeWorkspace, runtimeStatus, paneTargetOptions } =
    shellModel;
  const { writeTerminal } = terminalRuntime;
  const { workspaces, createDefaultWorkspace } = workspaceLayout;

  const paneTargetKeys = useMemo(
    () => paneTargetOptions.map((option) => option.targetKey),
    [paneTargetOptions],
  );
  const shellUi = useRuntimeShellUiState(paneTargetKeys);
  const { openBottomArea } = shellUi;
  const [textSenderInsertRequest, setTextSenderInsertRequest] =
    useState<TextSenderInsertRequest | null>(null);
  const nextTextSenderInsertRequestIdRef = useRef(0);
  const insertCommandNote = useCallback(
    (command: string) => {
      nextTextSenderInsertRequestIdRef.current += 1;
      setTextSenderInsertRequest({
        id: nextTextSenderInsertRequestIdRef.current,
        text: command,
      });
      openBottomArea("sender");
    },
    [openBottomArea],
  );
  const clearTextSenderInsertRequest = useCallback((requestId: number) => {
    setTextSenderInsertRequest((currentRequest) =>
      currentRequest?.id === requestId ? null : currentRequest,
    );
  }, []);
  const overlayController = useRuntimeOverlayController({
    saveError,
    clearSaveError,
  });
  const initializedRef = useRef(false);

  useKeybindingDispatcher({
    onCreateSession: () =>
      overlayController.openDialog({
        kind: "create-terminal",
        initialTab: "local",
        groupId: DEFAULT_GROUP_ID,
      }),
    onToggleLogs: () => undefined,
    onToggleToolPanel: shellUi.toggleToolPanel,
    onCycleToolPanel: shellUi.cycleTool,
  });

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    if (workspaces.length === 0) {
      createDefaultWorkspace();
    }
  }, [createDefaultWorkspace, workspaces.length]);

  const { targets: textSenderTargets, sendText: sendTextToTarget } = useRuntimeTextSender({
    paneTargetOptions,
    selectedTargetKey: shellUi.selectedTargetKey,
    writeTerminal,
    onError: overlayController.showError,
  });

  const toolPanelContent = (
    <RuntimeToolPanelContainer
      model={shellModel}
      activeTool={shellUi.activeTool}
      onOpenDialog={overlayController.openDialog}
      onRequestConfirm={overlayController.requestConfirm}
      onError={overlayController.showError}
      onInsertCommandNote={insertCommandNote}
    />
  );

  const overlays = (
    <RuntimeOverlays
      dialog={overlayController.dialog}
      error={overlayController.error}
      confirm={overlayController.confirm}
      helpDialog={overlayController.helpDialog}
      onCloseDialog={overlayController.closeDialog}
      onDismissConfirm={overlayController.dismissConfirm}
      onAcknowledgeError={overlayController.acknowledgeError}
      onCloseHelp={overlayController.closeHelp}
    />
  );

  const feedback = useMemo(
    () => ({
      reportError: overlayController.showError,
    }),
    [overlayController.showError],
  );

  return (
    <ApplicationFeedbackProvider value={feedback}>
      <RuntimeTerminalSurfacePortsProvider>
        <TerminalViewportProvider>
          <RuntimeAppShell
            activeTool={shellUi.activeTool}
            navBar={
              <RuntimeNavBarContainer
                model={shellModel}
                isLeftAreaOpen={shellUi.activeTool !== null}
                isBottomAreaOpen={shellUi.isBottomAreaOpen}
                isRightAreaOpen={shellUi.isRightAreaOpen}
                onToggleLeftArea={shellUi.toggleToolPanel}
                onToggleBottomArea={shellUi.toggleBottomArea}
                onToggleRightArea={shellUi.toggleRightArea}
                onHelpAction={overlayController.openHelp}
                onError={overlayController.showError}
              />
            }
            toolTitle={shellUi.activeTool ? TOOL_TITLES[shellUi.activeTool] : ""}
            toolPanelContent={toolPanelContent}
            mainArea={
              <RuntimeMainArea
                workspaces={workspaces}
                activeWorkspace={activeWorkspace}
                onCreateWorkspace={createDefaultWorkspace}
              />
            }
            onInsertCommandNote={insertCommandNote}
            bottomArea={
              shellUi.activeBottomAreaTabId === "sender" ? (
                <GlobalTextSender
                  targets={textSenderTargets}
                  selectedTargetId={shellUi.selectedTargetKey}
                  onSelectTarget={shellUi.setSelectedTargetKey}
                  onSend={sendTextToTarget}
                  insertRequest={textSenderInsertRequest}
                  onInsertRequestHandled={clearTextSenderInsertRequest}
                />
              ) : (
                <BottomTerminalPanel />
              )
            }
            bottomAreaTabs={BOTTOM_AREA_TABS}
            activeBottomAreaTabId={shellUi.activeBottomAreaTabId}
            overlay={overlays}
            runtimeStatus={runtimeStatus}
            isRightAreaOpen={shellUi.isRightAreaOpen}
            isBottomAreaOpen={shellUi.isBottomAreaOpen}
            isInteractionBlocked={overlayController.error !== null}
            onSelectTool={shellUi.toggleTool}
            onSelectBottomAreaTab={shellUi.setActiveBottomAreaTabId}
            onOpenSettings={() => overlayController.openDialog({ kind: "settings" })}
          />
        </TerminalViewportProvider>
      </RuntimeTerminalSurfacePortsProvider>
    </ApplicationFeedbackProvider>
  );
}
