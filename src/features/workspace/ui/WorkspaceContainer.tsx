import { useCallback, useState } from "react";
import type { PaneId, WindowId } from "../../../models";
import type { EditablePaneNode } from "../contracts";
import type { Workspace } from "../contracts";
import { isApplicationError } from "../../../models/applicationError";
import { useWorkspaceLayout } from "../state/WorkspaceContext";
import { PaneTree } from "./PaneTree";
import { InitWindowView } from "./InitWindowView";
import { WindowTabBar } from "./WindowTabBar";
import { SaveDialog } from "./dialogs/SaveDialog";
import { SaveWorkspaceDialog } from "./dialogs/SaveWorkspaceDialog";
import "./TabBar.css";

function updateNodeInTree(
  root: EditablePaneNode,
  nodeId: PaneId,
  updater: (node: EditablePaneNode) => EditablePaneNode,
): EditablePaneNode {
  if (root.id === nodeId) {
    return updater(root);
  }
  if (!root.children) return root;
  return {
    ...root,
    children: root.children.map((child) => updateNodeInTree(child, nodeId, updater)),
  };
}

interface WorkspaceContainerProps {
  workspace: Workspace;
}

export function WorkspaceContainer({ workspace }: WorkspaceContainerProps) {
  const {
    setActiveWorkspace,
    setActiveWindow,
    setActivePane,
    updateWindowPaneTree,
    createWindow,
    closeWindow,
    renameWindow,
    saveWorkspace,
    savedWorkspaces,
  } = useWorkspaceLayout();

  const activeWindow =
    workspace.windows.find((w) => w.id === workspace.activeWindowId) ??
    workspace.windows[0] ??
    null;

  const [renamingWindow, setRenamingWindow] = useState<{ id: WindowId; name: string } | null>(null);
  const [showSaveWorkspaceDialog, setShowSaveWorkspaceDialog] = useState(false);

  const handleActivatePane = useCallback(
    (windowId: WindowId, paneId: PaneId) => {
      setActiveWorkspace(workspace.id);
      setActiveWindow(workspace.id, windowId);
      setActivePane(workspace.id, windowId, paneId);
    },
    [workspace.id, setActiveWorkspace, setActiveWindow, setActivePane],
  );

  const handleUpdateNode = useCallback(
    (windowId: WindowId, nodeId: PaneId, updater: (node: EditablePaneNode) => EditablePaneNode) => {
      updateWindowPaneTree(workspace.id, windowId, (root) => {
        if (root.id === nodeId) {
          return updater(root);
        }
        return updateNodeInTree(root, nodeId, updater);
      });
    },
    [workspace.id, updateWindowPaneTree],
  );

  const handleSaveAll = useCallback(() => {
    if (workspace.name === "default") {
      setShowSaveWorkspaceDialog(true);
    } else {
      try {
        saveWorkspace(workspace.id, workspace.name);
      } catch (e) {
        if (
          isApplicationError(e, "workspace-name-conflict") ||
          isApplicationError(e, "workspace-name-reserved")
        ) {
          window.alert(e.message);
        }
      }
    }
  }, [workspace.name, workspace.id, saveWorkspace]);

  return (
    <div className="workspace-container" onMouseDown={() => setActiveWorkspace(workspace.id)}>
      <WindowTabBar
        workspaceId={workspace.id}
        workspace={workspace}
        activeWindowId={workspace.activeWindowId}
        onSelect={(windowId) => setActiveWindow(workspace.id, windowId)}
        onAdd={() => createWindow(workspace.id, undefined, undefined, undefined, "init")}
        onSaveAll={handleSaveAll}
        onCloseWindow={(windowId) => closeWindow(workspace.id, windowId)}
        onRenameWindow={(windowId) => {
          const window = workspace.windows.find((w) => w.id === windowId);
          if (window) {
            setRenamingWindow({ id: windowId, name: window.name });
          }
        }}
      />
      <div className="workspace-window-stack">
        {workspace.windows.map((window) => {
          const isWindowActive = window.id === activeWindow?.id;
          return (
            <div
              key={window.id}
              className={`terminal-pane ${isWindowActive ? "terminal-pane--active" : ""}`}
              aria-hidden={!isWindowActive}
            >
              {window.windowType === "init" ? (
                <InitWindowView workspace={workspace} windowId={window.id} />
              ) : (
                <PaneTree
                  workspace={workspace}
                  windowId={window.id}
                  node={window.rootPane}
                  isActive={true}
                  isWindowActive={isWindowActive}
                  activePaneId={window.activePaneId}
                  onActivatePane={handleActivatePane}
                  onUpdateNode={handleUpdateNode}
                />
              )}
            </div>
          );
        })}
      </div>
      {renamingWindow && (
        <SaveDialog
          isOpen={true}
          onClose={() => setRenamingWindow(null)}
          onSave={(name) => {
            renameWindow(workspace.id, renamingWindow.id, name);
            setRenamingWindow(null);
          }}
          defaultName={renamingWindow.name}
          title="Rename Window"
          label="Window Name"
        />
      )}
      <SaveWorkspaceDialog
        isOpen={showSaveWorkspaceDialog}
        onClose={() => setShowSaveWorkspaceDialog(false)}
        onSave={(name) => {
          saveWorkspace(workspace.id, name);
          setShowSaveWorkspaceDialog(false);
        }}
        defaultName={workspace.name}
        savedWorkspaces={savedWorkspaces}
      />
    </div>
  );
}
