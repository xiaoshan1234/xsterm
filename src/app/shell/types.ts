export type ToolId =
  | "files"
  | "find"
  | "command-notes"
  | "terminal-manager"
  | "tmux-manager"
  | "window-manager"
  | "workspace-manager"
  | "bookmarks";

export const TOOL_ORDER: readonly ToolId[] = [
  "terminal-manager",
  "find",
  "files",
  "command-notes",
  "tmux-manager",
  "window-manager",
  "workspace-manager",
  "bookmarks",
];

export type BottomAreaTabId = "sender" | "bottom-terminal";

export interface BottomAreaTab {
  id: BottomAreaTabId;
  label: string;
}

export const BOTTOM_AREA_TABS: readonly BottomAreaTab[] = [
  { id: "sender", label: "Sender" },
  { id: "bottom-terminal", label: "Terminal" },
];

export type PreviewDialogId =
  | "create-terminal"
  | "create-tmux"
  | "edit-terminal"
  | "edit-tmux"
  | "rename"
  | "confirm"
  | "error";

export const TOOL_TITLES: Readonly<Record<ToolId, string>> = {
  files: "Files",
  find: "Find in Terminal",
  "command-notes": "Command Notes",
  "terminal-manager": "Terminal Manager",
  "tmux-manager": "Tmux Manager",
  "window-manager": "Window Manager",
  "workspace-manager": "Workspace Manager",
  bookmarks: "Bookmarks",
};
