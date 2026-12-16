export type ToolId =
  | "find"
  | "terminal-manager"
  | "tmux-manager"
  | "window-manager"
  | "workspace-manager"
  | "bookmarks"
  | "settings";

export const TOOL_ORDER: readonly ToolId[] = [
  "terminal-manager",
  "find",
  "tmux-manager",
  "window-manager",
  "workspace-manager",
  "bookmarks",
  "settings",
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
  find: "Find in Terminal",
  "terminal-manager": "Terminal Manager",
  "tmux-manager": "Tmux Manager",
  "window-manager": "Window Manager",
  "workspace-manager": "Workspace Manager",
  bookmarks: "Bookmarks",
  settings: "Settings",
};
