import { useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import {
  BookmarkIcon,
  ChatIcon,
  FolderIcon,
  NoteIcon,
  SessionIcon,
  SettingsIcon,
  SearchIcon,
  WindowIcon,
  WorkspaceIcon,
} from "../../shared/icons/Icon";
import { TOOL_ORDER, type ToolId } from "./types";

const DRAG_THRESHOLD_PX = 4;

const TOOL_DEFINITIONS = {
  "terminal-manager": {
    id: "terminal-manager",
    label: "Terminal Manager",
    icon: ChatIcon,
  },
  find: { id: "find", label: "Find in Terminal", icon: SearchIcon },
  files: { id: "files", label: "Files", icon: FolderIcon },
  "command-notes": { id: "command-notes", label: "Command Notes", icon: NoteIcon },
  "tmux-manager": { id: "tmux-manager", label: "Tmux Manager", icon: SessionIcon },
  "window-manager": { id: "window-manager", label: "Window Manager", icon: WindowIcon },
  "workspace-manager": {
    id: "workspace-manager",
    label: "Workspace Manager",
    icon: WorkspaceIcon,
  },
  bookmarks: { id: "bookmarks", label: "Bookmarks", icon: BookmarkIcon },
} satisfies Record<ToolId, { id: ToolId; label: string; icon: typeof ChatIcon }>;

interface ToolbarProps {
  activeTool: ToolId | null;
  onSelectTool: (tool: ToolId) => void;
  onOpenSettings: () => void;
  toolOrder?: readonly ToolId[];
  onToolOrderChange?: (order: readonly ToolId[]) => void;
  disabledTools?: readonly ToolId[];
  disabledToolReason?: Partial<Record<ToolId, string>>;
}

type DropPosition = "before" | "after";

interface DropTarget {
  id: ToolId;
  position: DropPosition;
}

interface PendingDrag {
  id: ToolId;
  startX: number;
  startY: number;
}

export function Toolbar({
  activeTool,
  onSelectTool,
  onOpenSettings,
  toolOrder = TOOL_ORDER,
  onToolOrderChange,
  disabledTools = [],
  disabledToolReason = {},
}: ToolbarProps) {
  const [draggingId, setDraggingId] = useState<ToolId | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);

  const clearDragState = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleMouseDown = (toolId: ToolId, event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const pendingDrag: PendingDrag = {
      id: toolId,
      startX: event.clientX,
      startY: event.clientY,
    };
    let dragging = false;
    let activeDropTarget: DropTarget | null = null;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (
        !dragging &&
        Math.hypot(
          moveEvent.clientX - pendingDrag.startX,
          moveEvent.clientY - pendingDrag.startY,
        ) <= DRAG_THRESHOLD_PX
      ) {
        return;
      }

      if (!dragging) {
        dragging = true;
        setDraggingId(pendingDrag.id);
      }
      moveEvent.preventDefault();

      const items = Array.from(
        groupRef.current?.querySelectorAll<HTMLElement>("[data-tool-id]") ?? [],
      ).filter((item) => item.dataset.toolId !== pendingDrag.id);
      let nearestItem: HTMLElement | null = null;
      let nearestDistance = Number.POSITIVE_INFINITY;
      let nearestCenterY = 0;

      for (const item of items) {
        const bounds = item.getBoundingClientRect();
        const centerY = bounds.top + bounds.height / 2;
        const distance = Math.abs(moveEvent.clientY - centerY);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestItem = item;
          nearestCenterY = centerY;
        }
      }

      const targetId = nearestItem?.dataset.toolId as ToolId | undefined;
      if (!targetId) return;
      const nextDropTarget: DropTarget = {
        id: targetId,
        position: moveEvent.clientY >= nearestCenterY ? "after" : "before",
      };
      if (
        !activeDropTarget ||
        activeDropTarget.id !== nextDropTarget.id ||
        activeDropTarget.position !== nextDropTarget.position
      ) {
        activeDropTarget = nextDropTarget;
        setDropTarget(nextDropTarget);
      }
    };

    const handleMouseUp = () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);

      if (dragging) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);

        if (activeDropTarget) {
          const nextOrder = reorderToolbarItems(
            toolOrder,
            pendingDrag.id,
            activeDropTarget.id,
            activeDropTarget.position,
          );
          if (nextOrder.some((id, index) => id !== toolOrder[index])) {
            onToolOrderChange?.(nextOrder);
          }
        }
      }

      clearDragState();
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  return (
    <nav className="shell-toolbar" aria-label="Application tools">
      <div ref={groupRef} className="shell-toolbar-group">
        {toolOrder.map((toolId) => {
          const tool = TOOL_DEFINITIONS[toolId];
          const isDisabled = disabledTools.includes(tool.id);
          const disabledReason = disabledToolReason[tool.id];
          const dropPosition = dropTarget?.id === toolId ? dropTarget.position : null;
          const className = [
            "shell-toolbar-item",
            draggingId === toolId ? "shell-toolbar-item--dragging" : "",
            dropPosition ? `shell-toolbar-item--drop-${dropPosition}` : "",
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <div
              key={toolId}
              className={className}
              data-tool-id={toolId}
              title={isDisabled && disabledReason ? disabledReason : undefined}
              onMouseDown={(event) => handleMouseDown(toolId, event)}
              onClickCapture={(event) => {
                if (!suppressClickRef.current) return;
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              <ToolbarButton
                id={tool.id}
                label={tool.label}
                activeTool={activeTool}
                onSelectTool={onSelectTool}
                disabled={isDisabled}
                disabledReason={disabledReason}
                icon={<tool.icon size={18} />}
              />
            </div>
          );
        })}
      </div>
      <div className="shell-toolbar-spacer" />
      <div className="shell-toolbar-group">
        <button
          type="button"
          className="shell-toolbar-button"
          title="Settings"
          aria-label="Settings"
          onClick={onOpenSettings}
        >
          <SettingsIcon size={18} />
        </button>
      </div>
    </nav>
  );
}

export function reorderToolbarItems(
  toolOrder: readonly ToolId[],
  sourceId: ToolId,
  targetId: ToolId,
  position: DropPosition,
): ToolId[] {
  const nextOrder = [...toolOrder];
  const sourceIndex = nextOrder.indexOf(sourceId);
  if (sourceIndex < 0 || !nextOrder.includes(targetId) || sourceId === targetId) {
    return nextOrder;
  }

  nextOrder.splice(sourceIndex, 1);
  const targetIndex = nextOrder.indexOf(targetId);
  const insertionIndex = position === "after" ? targetIndex + 1 : targetIndex;
  nextOrder.splice(insertionIndex, 0, sourceId);
  return nextOrder;
}

interface ToolbarButtonProps {
  id: ToolId;
  label: string;
  icon: ReactNode;
  activeTool: ToolId | null;
  onSelectTool: (tool: ToolId) => void;
  disabled: boolean;
  disabledReason?: string;
}

function ToolbarButton({
  id,
  label,
  icon,
  activeTool,
  onSelectTool,
  disabled,
  disabledReason,
}: ToolbarButtonProps) {
  const isActive = activeTool === id;

  return (
    <button
      type="button"
      className={`shell-toolbar-button${isActive ? " shell-toolbar-button--active" : ""}`}
      title={disabled && disabledReason ? disabledReason : label}
      aria-label={label}
      aria-pressed={isActive}
      disabled={disabled}
      onClick={() => onSelectTool(id)}
    >
      {icon}
    </button>
  );
}
