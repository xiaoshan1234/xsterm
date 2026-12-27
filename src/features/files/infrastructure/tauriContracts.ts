import type { FileBrowserEntry, FileBrowserProtocol, FileTransferMode } from "../contracts";

export interface FileDirectoryListingDto {
  path: string;
  parentPath?: string;
  protocol: FileBrowserProtocol;
  entries: FileBrowserEntry[];
  isTruncated: boolean;
}

export interface FileTransferRequestDto {
  terminalId: number;
  sourcePath: string;
  destinationDirectory: string;
  mode: FileTransferMode;
}
