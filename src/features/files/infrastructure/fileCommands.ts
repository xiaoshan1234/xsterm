import { invoke } from "@tauri-apps/api/core";
import type { TerminalId } from "../../../models";
import type { FileDirectoryListing, FileTransferMode } from "../contracts";
import type { FileDirectoryListingDto } from "./tauriContracts";

type InvokeFunction = <Value>(command: string, args?: Record<string, unknown>) => Promise<Value>;

export interface FileCommandClient {
  listSessionDirectory(terminalId: TerminalId, path?: string): Promise<FileDirectoryListing>;
  transferSessionPath(
    terminalId: TerminalId,
    sourcePath: string,
    destinationDirectory: string,
    mode: FileTransferMode,
  ): Promise<void>;
}

export function createFileCommandClient(
  invokeFunction: InvokeFunction = defaultInvoke,
): FileCommandClient {
  return {
    async listSessionDirectory(
      terminalId: TerminalId,
      path?: string,
    ): Promise<FileDirectoryListing> {
      const listing = await invokeFunction<FileDirectoryListingDto>("list_session_directory", {
        terminalId,
        path,
      });
      return toFileDirectoryListing(listing);
    },
    async transferSessionPath(terminalId, sourcePath, destinationDirectory, mode) {
      await invokeFunction<void>("transfer_session_path", {
        terminalId,
        sourcePath,
        destinationDirectory,
        mode,
      });
    },
  };
}

function toFileDirectoryListing(listing: FileDirectoryListingDto): FileDirectoryListing {
  return {
    path: listing.path,
    ...(listing.parentPath === undefined ? {} : { parentPath: listing.parentPath }),
    protocol: listing.protocol,
    entries: listing.entries.map((entry) => ({
      name: entry.name,
      path: entry.path,
      isDirectory: entry.isDirectory,
      ...(entry.size === undefined ? {} : { size: entry.size }),
      ...(entry.modifiedAt === undefined ? {} : { modifiedAt: entry.modifiedAt }),
    })),
    isTruncated: listing.isTruncated,
  };
}

async function defaultInvoke<Value>(
  command: string,
  args?: Record<string, unknown>,
): Promise<Value> {
  return invoke<Value>(command, args);
}

export const fileCommands = createFileCommandClient();
