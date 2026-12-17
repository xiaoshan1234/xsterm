import type { TerminalId } from "../../models";

export type GitFileStatus =
  "added" | "modified" | "deleted" | "renamed" | "untracked" | "conflicted";

export interface GitTreeFile {
  path: string;
  status?: GitFileStatus;
}

export interface GitTreeSnapshot {
  repositoryName: string;
  rootPath: string;
  branch?: string;
  files: GitTreeFile[];
  isTruncated: boolean;
}

export type GitTreeLoader = (terminalId: TerminalId) => Promise<GitTreeSnapshot>;
