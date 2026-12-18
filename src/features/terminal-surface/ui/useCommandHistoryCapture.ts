import { useEffect, useRef, type RefObject } from "react";
import type { Terminal as XTerm } from "@xterm/xterm";
import type { TerminalId } from "../../../models";
import {
  consumeTerminalCommandInput,
  createCommandInputCaptureState,
} from "./commandHistoryCapture";

const ECHO_CONFIRMATION_TIMEOUT_MS = 800;
const MIN_COMMAND_LENGTH = 2;

interface PendingCommand {
  command: string;
  expiresAt: number;
  timeoutId: number;
}

interface UseCommandHistoryCaptureOptions {
  termRef: RefObject<XTerm | null>;
  terminalId: TerminalId;
  isActive: boolean;
  isConnected: boolean;
  recordCommand: (terminalId: TerminalId, command: string) => void;
}

export function useCommandHistoryCapture({
  termRef,
  terminalId,
  isActive,
  isConnected,
  recordCommand,
}: UseCommandHistoryCaptureOptions): void {
  const isActiveRef = useRef(isActive);
  const isConnectedRef = useRef(isConnected);
  const recordCommandRef = useRef(recordCommand);
  const pendingCommandRef = useRef<PendingCommand | null>(null);
  const captureStateRef = useRef(createCommandInputCaptureState());

  isActiveRef.current = isActive;
  isConnectedRef.current = isConnected;
  recordCommandRef.current = recordCommand;

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    captureStateRef.current = createCommandInputCaptureState();

    const clearPendingCommand = () => {
      const pendingCommand = pendingCommandRef.current;
      if (pendingCommand) {
        window.clearTimeout(pendingCommand.timeoutId);
        pendingCommandRef.current = null;
      }
    };

    const tryConfirmPendingCommand = () => {
      const pendingCommand = pendingCommandRef.current;
      if (!pendingCommand) return;
      if (Date.now() > pendingCommand.expiresAt) {
        clearPendingCommand();
        return;
      }
      if (term.buffer.active.type === "alternate") {
        clearPendingCommand();
        return;
      }
      if (!hasEchoedCommand(term, pendingCommand.command)) return;

      window.clearTimeout(pendingCommand.timeoutId);
      pendingCommandRef.current = null;
      recordCommandRef.current(terminalId, pendingCommand.command);
    };

    const inputDisposer = term.onData((data) => {
      if (
        !isActiveRef.current ||
        !isConnectedRef.current ||
        term.buffer.active.type === "alternate"
      ) {
        captureStateRef.current = createCommandInputCaptureState();
        clearPendingCommand();
        return;
      }

      const result = consumeTerminalCommandInput(captureStateRef.current, data);
      captureStateRef.current = result.state;
      for (const command of result.submittedCommands) {
        if (command.length < MIN_COMMAND_LENGTH) continue;
        clearPendingCommand();
        const timeoutId = window.setTimeout(tryConfirmPendingCommand, ECHO_CONFIRMATION_TIMEOUT_MS);
        pendingCommandRef.current = {
          command,
          expiresAt: Date.now() + ECHO_CONFIRMATION_TIMEOUT_MS,
          timeoutId,
        };
        tryConfirmPendingCommand();
      }
    });
    const writeParsedDisposer = term.onWriteParsed(tryConfirmPendingCommand);

    return () => {
      clearPendingCommand();
      inputDisposer.dispose();
      writeParsedDisposer.dispose();
    };
  }, [termRef, terminalId]);
}

function hasEchoedCommand(term: XTerm, command: string): boolean {
  const buffer = term.buffer.active;
  const cursorLine = buffer.baseY + buffer.cursorY;
  const firstLine = Math.max(0, cursorLine - 4);
  const lastLine = Math.min(buffer.length - 1, cursorLine + 1);
  const contextLines: string[] = [];
  for (let lineIndex = firstLine; lineIndex <= lastLine; lineIndex += 1) {
    contextLines.push(buffer.getLine(lineIndex)?.translateToString(true) ?? "");
  }
  return normalizeEchoText(contextLines.join("")).includes(normalizeEchoText(command));
}

function normalizeEchoText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
