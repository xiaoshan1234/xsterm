import type { FileBrowserEntry, FileBrowserProtocol } from "../contracts";

export interface FileDirectoryListingDto {
  path: string;
  parentPath?: string;
  protocol: FileBrowserProtocol;
  entries: FileBrowserEntry[];
  isTruncated: boolean;
}
