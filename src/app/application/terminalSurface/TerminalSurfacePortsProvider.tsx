import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  isTmuxPaneTerminal,
  terminalClipboard,
  terminalStreamActions,
  useTerminalRuntime,
} from "../../../features/terminal";
import { tmuxControllerActions, useTmuxRuntime } from "../../../features/tmux";
import {
  TerminalSurfacePortsProvider,
  type TerminalSurfacePorts,
  type TerminalKeyActionId,
  vtDisplayActions,
} from "../../../features/terminal-surface";
import { findMatchingKeybinding, useSessionPreferences } from "../../../features/settings";
import type { KeyChord } from "../../../shared/keyboard";
import { useCommandNotes } from "../../../features/command-notes";

export function RuntimeTerminalSurfacePortsProvider({ children }: { children: ReactNode }) {
  const terminalRuntime = useTerminalRuntime();
  const { tmuxControllerErrors, dismissTmuxControllerError } = useTmuxRuntime();
  const { keybindings } = useSessionPreferences();
  const { recordCommand, syncHistoryInput } = useCommandNotes();
  const terminalsRef = useRef(terminalRuntime.terminals);

  useEffect(() => {
    terminalsRef.current = terminalRuntime.terminals;
  }, [terminalRuntime.terminals]);

  const isTmuxTerminal = useCallback((terminalId: number) => {
    return terminalsRef.current.some(
      (terminal) => terminal.id === terminalId && isTmuxPaneTerminal(terminal),
    );
  }, []);

  const shouldBlockAppChord = useCallback(
    (chord: KeyChord) => findMatchingKeybinding(keybindings, chord, "app") !== undefined,
    [keybindings],
  );

  const resolveTerminalAction = useCallback(
    (chord: KeyChord): TerminalKeyActionId | undefined => {
      const binding = findMatchingKeybinding(keybindings, chord, "terminal");
      return binding ? (binding.actionId as TerminalKeyActionId) : undefined;
    },
    [keybindings],
  );
  const recordTerminalCommand = useCallback(
    (_terminalId: number, command: string) => recordCommand(command),
    [recordCommand],
  );
  const reportTerminalCommandInput = useCallback(
    (_terminalId: number, command: string, isReplaceable: boolean) => {
      syncHistoryInput(command, isReplaceable);
    },
    [syncHistoryInput],
  );

  const ports = useMemo<TerminalSurfacePorts>(
    () => ({
      session: {
        getEffectiveLocalEcho: terminalRuntime.getEffectiveLocalEcho,
        reconnect: terminalRuntime.reconnectSession,
        resize: terminalRuntime.resizeTerminal,
        reportSize: terminalRuntime.reportTerminalSize,
        uploadImage: terminalRuntime.uploadImageToSshTerminal,
        write: terminalRuntime.writeTerminal,
        isTmuxTerminal,
        touchActivity: terminalRuntime.touchTerminalActivity,
        toggleBookmark: terminalRuntime.toggleBookmark,
        clearBookmarks: terminalRuntime.clearBookmarks,
      },
      stream: {
        subscribeOutput: terminalStreamActions.subscribeOutput,
        writeBytes: terminalStreamActions.writeBytes,
      },
      vt: vtDisplayActions,
      clipboard: terminalClipboard,
      tmux: {
        capturePane: tmuxControllerActions.capturePane,
        getControllerError: (controllerId) => tmuxControllerErrors.get(controllerId),
        retryController: async (controllerId) => {
          const error = tmuxControllerErrors.get(controllerId);
          if (!error) return;
          await tmuxControllerActions.attachSession(error.config);
        },
        dismissControllerError: dismissTmuxControllerError,
      },
      keyboard: {
        shouldBlockAppChord,
        resolveTerminalAction,
      },
      history: {
        recordCommand: recordTerminalCommand,
        reportCommandInput: reportTerminalCommandInput,
      },
    }),
    [
      dismissTmuxControllerError,
      terminalRuntime.getEffectiveLocalEcho,
      terminalRuntime.reconnectSession,
      terminalRuntime.reportTerminalSize,
      terminalRuntime.resizeTerminal,
      terminalRuntime.clearBookmarks,
      terminalRuntime.toggleBookmark,
      terminalRuntime.touchTerminalActivity,
      terminalRuntime.uploadImageToSshTerminal,
      terminalRuntime.writeTerminal,
      isTmuxTerminal,
      tmuxControllerErrors,
      shouldBlockAppChord,
      resolveTerminalAction,
      recordTerminalCommand,
      reportTerminalCommandInput,
    ],
  );

  return <TerminalSurfacePortsProvider ports={ports}>{children}</TerminalSurfacePortsProvider>;
}
