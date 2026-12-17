import type { TerminalId } from "../../../models";
import type { FileDirectoryListing } from "../contracts";
import { fileCommands } from "../infrastructure/fileCommands";

export const fileBrowserActions = {
  listDirectory(terminalId: TerminalId, path?: string): Promise<FileDirectoryListing> {
    return fileCommands.listSessionDirectory(terminalId, path);
  },
};
