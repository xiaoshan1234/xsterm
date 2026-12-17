import { invoke } from "@tauri-apps/api/core";
import type { TerminalId } from "../../../models";
import type { GitFileStatus, GitTreeSnapshot } from "../contracts";
import type { GitTreeSnapshotDto } from "./tauriContracts";

type InvokeFunction = <Value>(command: string, args?: Record<string, unknown>) => Promise<Value>;

export interface GitTreeCommandClient {
  getSessionGitTree(terminalId: TerminalId): Promise<GitTreeSnapshot>;
}

export function createGitTreeCommandClient(
  invokeFunction: InvokeFunction = defaultInvoke,
): GitTreeCommandClient {
  return {
    async getSessionGitTree(terminalId: TerminalId): Promise<GitTreeSnapshot> {
      const snapshot = await invokeFunction<GitTreeSnapshotDto>("get_session_git_tree", {
        terminalId,
      });
      return toGitTreeSnapshot(snapshot);
    },
  };
}

function toGitTreeSnapshot(snapshot: GitTreeSnapshotDto): GitTreeSnapshot {
  return {
    repositoryName: snapshot.repositoryName,
    rootPath: snapshot.rootPath,
    ...(snapshot.branch === undefined ? {} : { branch: snapshot.branch }),
    files: snapshot.files.map((file) => ({
      path: file.path,
      ...(file.status === undefined || !isGitFileStatus(file.status)
        ? {}
        : { status: file.status }),
    })),
    isTruncated: snapshot.isTruncated,
  };
}

function isGitFileStatus(value: string): value is GitFileStatus {
  return (
    value === "added" ||
    value === "modified" ||
    value === "deleted" ||
    value === "renamed" ||
    value === "untracked" ||
    value === "conflicted"
  );
}

async function defaultInvoke<Value>(
  command: string,
  args?: Record<string, unknown>,
): Promise<Value> {
  return invoke<Value>(command, args);
}

export const gitTreeCommands = createGitTreeCommandClient();
