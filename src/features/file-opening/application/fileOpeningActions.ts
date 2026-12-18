import type { TerminalId } from "../../../models";
import { resolveFileOpenProgram, type FileOpenPrograms } from "../contracts";
import { fileOpeningCommands } from "../infrastructure/fileOpeningCommands";

export const fileOpeningActions = {
  openFile(terminalId: TerminalId, path: string, programs: FileOpenPrograms): Promise<void> {
    return fileOpeningCommands.openSessionFile(
      terminalId,
      path,
      resolveFileOpenProgram(path, programs),
    );
  },
};
