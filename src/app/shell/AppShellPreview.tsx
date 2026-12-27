import { useMemo, useRef, useState } from "react";
import { createTerminalId } from "../../models";
import { ThemeProvider } from "../../shared/theme/ThemeContext";
import {
  getDefaultKeybindings,
  SessionPreferencesProvider,
  SettingsDialog,
  type SessionPreferencesContextType,
} from "../../features/settings";
import { GlobalOverlayHost } from "./GlobalOverlayHost";
import { GlobalTextSender } from "../../features/command-sender";
import { MainAreaPreview } from "./MainAreaPreview";
import { ManagerPreview } from "./ManagerPreview";
import { PreviewDialogs } from "./PreviewDialogs";
import { AppShell } from "./AppShell";
import { NavBarView } from "../NavBar";
import { HelpDialog, type HelpDialogId } from "./HelpDialog";
import {
  BOTTOM_AREA_TABS,
  TOOL_ORDER,
  TOOL_TITLES,
  type BottomAreaTabId,
  type PreviewDialogId,
  type ToolId,
} from "./types";
import { type ShellStatusViewData } from "../application/shellModel/shellStatusViewModel";
import { HistoryIcon, SearchIcon } from "../../shared/icons/Icon";
import { RightSidebar } from "./RightSidebar";
import { BottomTerminalPanel } from "./BottomTerminalPanel";

const WORKSPACES = ["Default", "Project X", "Infrastructure"];
const PREVIEW_TERMINAL_ITEMS = [
  { configId: "local-powershell", name: "Local PowerShell" },
  { configId: "production-ssh", name: "Production SSH" },
];

const TEXT_SENDER_TARGETS = [
  {
    id: "raw:workspace-1:window-1:pane-1",
    label: "Local PowerShell",
    breadcrumb: "Default / 1. Main / Pane 1",
    status: "Connected",
    isAvailable: true,
  },
  {
    id: "raw:workspace-1:window-1:pane-2",
    label: "Production SSH",
    breadcrumb: "Default / 1. Main / Pane 2",
    status: "Connected",
    isAvailable: true,
  },
  {
    id: "tmux:3:@1:%2",
    label: "Tmux dev · editor",
    breadcrumb: "Project X / 2. Tmux dev:@1 / %2",
    status: "Connected",
    isAvailable: true,
  },
];

const PREVIEW_RUNTIME_STATUS: ShellStatusViewData = {
  terminalId: createTerminalId(1),
  status: "connected",
  name: "Local PowerShell",
  kind: "Local",
  detail: "pwsh / Main",
  size: { cols: 120, rows: 36 },
  paneNumber: 1,
  paneCount: 2,
};

const PREVIEW_SESSION_PREFERENCES: SessionPreferencesContextType = {
  globalLocalEcho: false,
  setGlobalLocalEcho: () => undefined,
  fileOpenPrograms: { image: "", text: "", video: "" },
  updateFileOpenProgram: () => undefined,
  keybindings: getDefaultKeybindings(),
  updateKeybinding: () => undefined,
  resetKeybinding: () => undefined,
  resetAllKeybindings: () => undefined,
};

export function AppShellPreview() {
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [toolOrder, setToolOrder] = useState<ToolId[]>(() => [...TOOL_ORDER]);
  const [activeWorkspace, setActiveWorkspace] = useState("Default");
  const [workspaces, setWorkspaces] = useState<string[]>([...WORKSPACES]);
  const [isRightAreaOpen, setIsRightAreaOpen] = useState(true);
  const [isBottomAreaOpen, setIsBottomAreaOpen] = useState(false);
  const [activeBottomAreaTabId, setActiveBottomAreaTabId] = useState<BottomAreaTabId>("sender");
  const [selectedTargetId, setSelectedTargetId] = useState(TEXT_SENDER_TARGETS[0].id);
  const [activeDialog, setActiveDialog] = useState<PreviewDialogId | null>(null);
  const [helpDialog, setHelpDialog] = useState<HelpDialogId | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const lastToolRef = useRef<ToolId>("terminal-manager");

  const toolPanelContent = useMemo(
    () =>
      activeTool ? <ManagerPreview activeTool={activeTool} onOpenDialog={setActiveDialog} /> : null,
    [activeTool],
  );

  const handleCloseWorkspace = (workspaceName: string) => {
    if (workspaceName.toLowerCase() === "default") return;

    const remainingWorkspaces = workspaces.filter((workspace) => workspace !== workspaceName);
    setWorkspaces(remainingWorkspaces);
    if (activeWorkspace === workspaceName) {
      setActiveWorkspace(remainingWorkspaces[0] ?? "Default");
    }
  };

  const handleSelectTool = (tool: ToolId) => {
    setActiveTool((currentTool) => {
      if (currentTool !== null && currentTool !== tool) {
        lastToolRef.current = currentTool;
      }
      const nextTool = currentTool === tool ? null : tool;
      if (nextTool !== null) {
        lastToolRef.current = nextTool;
      }
      return nextTool;
    });
  };

  const toggleLeftArea = () => {
    setActiveTool((currentTool) => (currentTool === null ? lastToolRef.current : null));
  };

  return (
    <AppShell
      activeTool={activeTool}
      toolOrder={toolOrder}
      onToolOrderChange={(order) => setToolOrder([...order])}
      navBar={
        <NavBarView
          terminalItems={PREVIEW_TERMINAL_ITEMS}
          workspaces={workspaces}
          workspaceName={activeWorkspace}
          isLeftAreaOpen={activeTool !== null}
          isBottomAreaOpen={isBottomAreaOpen}
          isRightAreaOpen={isRightAreaOpen}
          isMaximized={false}
          onMinimize={() => undefined}
          onMaximize={() => undefined}
          onClose={() => undefined}
          onSelectWorkspace={setActiveWorkspace}
          onCloseWorkspace={handleCloseWorkspace}
          onToggleLeftArea={toggleLeftArea}
          onToggleBottomArea={() => setIsBottomAreaOpen((current) => !current)}
          onToggleRightArea={() => setIsRightAreaOpen((current) => !current)}
          onHelpAction={setHelpDialog}
          onOpenTerminal={() => undefined}
        />
      }
      toolTitle={activeTool ? TOOL_TITLES[activeTool] : ""}
      toolPanelContent={toolPanelContent}
      mainArea={<MainAreaPreview onOpenDialog={setActiveDialog} />}
      rightSidebar={
        <RightSidebar
          panels={[
            {
              id: "command-history",
              label: "History",
              icon: <HistoryIcon size={15} />,
              content: (
                <div className="shell-right-sidebar-preview-history">
                  <div className="shell-right-sidebar-preview-search">
                    <span className="shell-right-sidebar-preview-search-icon" aria-hidden="true">
                      <SearchIcon size={14} />
                    </span>
                    <input
                      type="text"
                      aria-label="Search command history"
                      placeholder="Search history"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <ul className="shell-right-sidebar-preview-list" aria-label="Recent commands">
                    <li>git status</li>
                    <li>npm run dev</li>
                    <li>cargo test</li>
                  </ul>
                </div>
              ),
            },
          ]}
        />
      }
      bottomArea={
        activeBottomAreaTabId === "sender" ? (
          <GlobalTextSender
            targets={TEXT_SENDER_TARGETS}
            selectedTargetId={selectedTargetId}
            onSelectTarget={setSelectedTargetId}
            onSend={async () => undefined}
          />
        ) : (
          <BottomTerminalPanel />
        )
      }
      bottomAreaTabs={BOTTOM_AREA_TABS}
      activeBottomAreaTabId={activeBottomAreaTabId}
      overlay={
        <GlobalOverlayHost>
          <PreviewDialogs activeDialog={activeDialog} onClose={() => setActiveDialog(null)} />
          <HelpDialog activeDialog={helpDialog} onClose={() => setHelpDialog(null)} />
          {isSettingsOpen && (
            <ThemeProvider>
              <SessionPreferencesProvider value={PREVIEW_SESSION_PREFERENCES}>
                <SettingsDialog isOpen onClose={() => setIsSettingsOpen(false)} />
              </SessionPreferencesProvider>
            </ThemeProvider>
          )}
        </GlobalOverlayHost>
      }
      runtimeStatus={PREVIEW_RUNTIME_STATUS}
      bookmarkCount={0}
      bookmarkIndex={0}
      onPrevBookmark={() => undefined}
      onNextBookmark={() => undefined}
      isRightAreaOpen={isRightAreaOpen}
      isBottomAreaOpen={isBottomAreaOpen}
      isInteractionBlocked={activeDialog === "error"}
      onSelectTool={handleSelectTool}
      onSelectBottomAreaTab={setActiveBottomAreaTabId}
      onCloseBottomArea={() => setIsBottomAreaOpen(false)}
      onOpenSettings={() => setIsSettingsOpen(true)}
    />
  );
}
