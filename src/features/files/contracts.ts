import type { TerminalId } from "../../models";

export type FileBrowserProtocol = "local" | "sftp";
export type FileTransferMode = "copy" | "move";

export interface FileBrowserEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size?: number;
  modifiedAt?: number;
}

export interface FileDirectoryListing {
  path: string;
  parentPath?: string;
  protocol: FileBrowserProtocol;
  entries: FileBrowserEntry[];
  isTruncated: boolean;
}

export type DirectoryLoader = (
  terminalId: TerminalId,
  path?: string,
) => Promise<FileDirectoryListing>;

export type PathTransferrer = (
  terminalId: TerminalId,
  sourcePath: string,
  destinationDirectory: string,
  mode: FileTransferMode,
) => Promise<void>;
