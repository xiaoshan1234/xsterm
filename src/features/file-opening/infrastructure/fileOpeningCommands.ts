import { invoke } from "@tauri-apps/api/core";
import type { TerminalId } from "../../../models";

type InvokeFunction = <Value>(command: string, args?: Record<string, unknown>) => Promise<Value>;

export interface FileOpeningCommandClient {
  openSessionFile(terminalId: TerminalId, path: string, program?: string): Promise<void>;
}

export function createFileOpeningCommandClient(
  invokeFunction: InvokeFunction = defaultInvoke,
): FileOpeningCommandClient {
  return {
    async openSessionFile(terminalId: TerminalId, path: string, program?: string): Promise<void> {
      await invokeFunction<void>("open_session_file", {
        terminalId,
        path,
        ...(program === undefined ? {} : { program }),
      });
    },
  };
}

async function defaultInvoke<Value>(
  command: string,
  args?: Record<string, unknown>,
): Promise<Value> {
  return invoke<Value>(command, args);
}

export const fileOpeningCommands = createFileOpeningCommandClient();
