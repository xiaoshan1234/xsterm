import { type ReactNode } from "react";
import { CloseIcon } from "../../shared/icons/Icon";
import { BottomBar } from "./BottomBar";
import { Toolbar } from "./Toolbar";
import { ToolPanel } from "./ToolPanel";
import { type BottomAreaTab, type BottomAreaTabId, type ToolId } from "./types";
import { useToolPanelWidth } from "./useToolPanelWidth";
import {
  MAX_TEXT_SENDER_HEIGHT,
  MIN_TEXT_SENDER_HEIGHT,
  useTextSenderHeight,
} from "./useTextSenderHeight";
import { type ShellStatusViewData } from "../application/shellModel/shellStatusViewModel";
import "./AppShell.css";

export interface AppShellProps {
  activeTool: ToolId | null;
  toolOrder?: readonly ToolId[];
  onToolOrderChange?: (order: readonly ToolId[]) => void;
  navBar: ReactNode;
  toolTitle: string;
  toolPanelContent: ReactNode;
  mainArea: ReactNode;
  rightSidebar: ReactNode;
  bottomArea: ReactNode;
  bottomAreaTabs: readonly BottomAreaTab[];
  activeBottomAreaTabId: BottomAreaTabId;
  overlay: ReactNode;
  runtimeStatus: ShellStatusViewData | null;
  bookmarkCount: number;
  bookmarkIndex: number;
  onPrevBookmark: () => void;
  onNextBookmark: () => void;
  isRightAreaOpen: boolean;
  isBottomAreaOpen: boolean;
  isInteractionBlocked?: boolean;
  onSelectTool: (tool: ToolId) => void;
  onSelectBottomAreaTab: (tabId: BottomAreaTabId) => void;
  onCloseBottomArea: () => void;
  onOpenSettings: () => void;
  disabledTools?: readonly ToolId[];
  disabledToolReason?: Partial<Record<ToolId, string>>;
}

export function AppShell({
  activeTool,
  toolOrder,
  onToolOrderChange,
  navBar,
  toolTitle,
  toolPanelContent,
  mainArea,
  rightSidebar,
  bottomArea,
  bottomAreaTabs,
  activeBottomAreaTabId,
  overlay,
  runtimeStatus,
  bookmarkCount,
  bookmarkIndex,
  onPrevBookmark,
  onNextBookmark,
  isRightAreaOpen,
  isBottomAreaOpen,
  isInteractionBlocked = false,
  onSelectTool,
  onSelectBottomAreaTab,
  onCloseBottomArea,
  onOpenSettings,
  disabledTools,
  disabledToolReason,
}: AppShellProps) {
  const { width: toolPanelWidth, startResize, nudgeWidth } = useToolPanelWidth();
  const {
    height: textSenderHeight,
    startResize: startTextSenderResize,
    nudgeHeight: nudgeTextSenderHeight,
  } = useTextSenderHeight();

  return (
    <div className="shell-root">
      <div
        className="shell-content"
        {...(isInteractionBlocked ? { inert: true, "aria-hidden": true } : {})}
      >
        {navBar}
        <div className="shell-body">
          <aside className="shell-left-sidebar">
            <Toolbar
              activeTool={activeTool}
              toolOrder={toolOrder}
              onToolOrderChange={onToolOrderChange}
              onSelectTool={onSelectTool}
              onOpenSettings={onOpenSettings}
              disabledTools={disabledTools}
              disabledToolReason={disabledToolReason}
            />
            {activeTool && (
              <ToolPanel
                title={toolTitle}
                width={toolPanelWidth}
                onResizeStart={startResize}
                onResizeBy={nudgeWidth}
              >
                {toolPanelContent}
              </ToolPanel>
            )}
          </aside>
          <main className="shell-main-area">
            <div className="shell-main-content">{mainArea}</div>
            <div
              className={`shell-bottom-area ${isBottomAreaOpen ? "" : "shell-bottom-area--closed"}`}
              aria-hidden={!isBottomAreaOpen}
              style={isBottomAreaOpen ? { height: `${textSenderHeight}px` } : undefined}
            >
              {isBottomAreaOpen && (
                <div
                  className="shell-bottom-area-resizer"
                  role="separator"
                  aria-label="Resize bottom area"
                  aria-orientation="horizontal"
                  aria-valuemin={MIN_TEXT_SENDER_HEIGHT}
                  aria-valuemax={MAX_TEXT_SENDER_HEIGHT}
                  aria-valuenow={textSenderHeight}
                  tabIndex={0}
                  onMouseDown={startTextSenderResize}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      nudgeTextSenderHeight(8);
                    } else if (event.key === "ArrowDown") {
                      event.preventDefault();
                      nudgeTextSenderHeight(-8);
                    }
                  }}
                />
              )}
              <div className="shell-bottom-area-tabs">
                <div
                  className="shell-bottom-area-tab-list"
                  role="tablist"
                  aria-label="Bottom area tabs"
                >
                  {bottomAreaTabs.map((tab) => {
                    const isActive = tab.id === activeBottomAreaTabId;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        id={`shell-bottom-area-tab-${tab.id}`}
                        className={`shell-bottom-area-tab ${
                          isActive ? "shell-bottom-area-tab--active" : ""
                        }`}
                        role="tab"
                        aria-selected={isActive}
                        aria-controls={`shell-bottom-area-panel-${tab.id}`}
                        onClick={() => onSelectBottomAreaTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="shell-bottom-area-close"
                  aria-label="Close bottom area"
                  title="Close bottom area"
                  onClick={onCloseBottomArea}
                >
                  <CloseIcon size={14} />
                </button>
              </div>
              <div
                id={`shell-bottom-area-panel-${activeBottomAreaTabId}`}
                className="shell-bottom-area-content"
                role="tabpanel"
                aria-labelledby={`shell-bottom-area-tab-${activeBottomAreaTabId}`}
              >
                {bottomArea}
              </div>
            </div>
          </main>
          <div className="shell-right-area-slot" hidden={!isRightAreaOpen}>
            {rightSidebar}
          </div>
        </div>
        <BottomBar
          runtimeStatus={runtimeStatus}
          bookmarkCount={bookmarkCount}
          bookmarkIndex={bookmarkIndex}
          onPrevBookmark={onPrevBookmark}
          onNextBookmark={onNextBookmark}
        />
      </div>
      {overlay}
    </div>
  );
}
