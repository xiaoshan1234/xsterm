import {
  BookmarkIcon,
  ChatIcon,
  NoteIcon,
  SessionIcon,
  SettingsIcon,
  SearchIcon,
  WindowIcon,
  WorkspaceIcon,
} from "../../shared/icons/Icon";
import { type ToolId } from "./types";

interface ToolbarProps {
  activeTool: ToolId | null;
  onSelectTool: (tool: ToolId) => void;
  disabledTools?: readonly ToolId[];
  disabledToolReason?: Partial<Record<ToolId, string>>;
}

const CONFIGURATION_TOOLS = [
  { id: "terminal-manager", label: "Terminal Manager", icon: ChatIcon },
  { id: "find", label: "Find in Terminal", icon: SearchIcon },
  { id: "command-notes", label: "Command Notes", icon: NoteIcon },
  { id: "tmux-manager", label: "Tmux Manager", icon: SessionIcon },
  { id: "window-manager", label: "Window Manager", icon: WindowIcon },
  { id: "workspace-manager", label: "Workspace Manager", icon: WorkspaceIcon },
  { id: "bookmarks", label: "Bookmarks", icon: BookmarkIcon },
] as const;

export function Toolbar({
  activeTool,
  onSelectTool,
  disabledTools = [],
  disabledToolReason = {},
}: ToolbarProps) {
  return (
    <nav className="shell-toolbar" aria-label="Application tools">
      <div className="shell-toolbar-group">
        {CONFIGURATION_TOOLS.map((tool) => (
          <ToolbarButton
            key={tool.id}
            id={tool.id}
            label={tool.label}
            activeTool={activeTool}
            onSelectTool={onSelectTool}
            disabled={disabledTools.includes(tool.id)}
            disabledReason={disabledToolReason[tool.id]}
            icon={<tool.icon size={18} />}
          />
        ))}
      </div>
      <div className="shell-toolbar-spacer" />
      <div className="shell-toolbar-group">
        <ToolbarButton
          id="settings"
          label="Settings"
          activeTool={activeTool}
          onSelectTool={onSelectTool}
          disabled={disabledTools.includes("settings")}
          disabledReason={disabledToolReason.settings}
          icon={<SettingsIcon size={18} />}
        />
      </div>
    </nav>
  );
}

interface ToolbarButtonProps {
  id: ToolId;
  label: string;
  icon: React.ReactNode;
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
