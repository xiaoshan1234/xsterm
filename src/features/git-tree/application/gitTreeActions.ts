import type { TerminalId } from "../../../models";
import type { GitTreeSnapshot } from "../contracts";
import { gitTreeCommands } from "../infrastructure/gitTreeCommands";

export const gitTreeActions = {
  getSessionGitTree(terminalId: TerminalId): Promise<GitTreeSnapshot> {
    return gitTreeCommands.getSessionGitTree(terminalId);
  },
};
