import type { GitFileStatus } from "../contracts";

export interface GitTreeFileDto {
  path: string;
  status?: GitFileStatus;
}

export interface GitTreeSnapshotDto {
  repositoryName: string;
  rootPath: string;
  branch?: string;
  files: GitTreeFileDto[];
  isTruncated: boolean;
}
