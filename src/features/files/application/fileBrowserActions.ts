import type { TerminalId } from "../../../models";
import type { FileDirectoryListing, FileTransferMode } from "../contracts";
import { fileCommands } from "../infrastructure/fileCommands";
import { writeText } from "../infrastructure/clipboardGateway";

export const fileBrowserActions = {
  listDirectory(terminalId: TerminalId, path?: string): Promise<FileDirectoryListing> {
    return fileCommands.listSessionDirectory(terminalId, path);
  },
  copyPath(path: string): Promise<void> {
    return writeText(path);
  },
  transferPath(
    terminalId: TerminalId,
    sourcePath: string,
    destinationDirectory: string,
    mode: FileTransferMode,
  ): Promise<void> {
    return fileCommands.transferSessionPath(terminalId, sourcePath, destinationDirectory, mode);
  },
};
