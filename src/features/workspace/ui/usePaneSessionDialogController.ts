import { useCallback, useRef, useState } from "react";
import { isApplicationError } from "../../../models/applicationError";
import type { PaneId, TerminalId, WindowId, WorkspaceId } from "../../../models";
import type { Terminal } from "../../terminal";
import type { PaneIntentActions, PaneSessionIntentActions, PaneSplitDirection } from "../contracts";

interface UsePaneSessionDialogControllerOptions {
  workspaceId: WorkspaceId;
  windowId: WindowId;
  paneId: PaneId;
  terminal?: Terminal;
  paneTerminalId?: TerminalId;
  paneConfigId?: string;
  paneIntents: Pick<PaneIntentActions, "attachExistingTerminal" | "splitPaneWithTerminal">;
  paneSessionIntents: Pick<
    PaneSessionIntentActions,
    "attachSavedConfigToPane" | "splitPaneWithSavedConfig"
  >;
  reportError: (title: string, cause: unknown) => void;
}

export function usePaneSessionDialogController({
  workspaceId,
  windowId,
  paneId,
  terminal,
  paneTerminalId,
  paneConfigId,
  paneIntents,
  paneSessionIntents,
  reportError,
}: UsePaneSessionDialogControllerOptions) {
  const [showSessionDialog, setShowSessionDialog] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const startSubmitting = useCallback(() => {
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    return true;
  }, []);

  const endSubmitting = useCallback(() => {
    isSubmittingRef.current = false;
    setIsSubmitting(false);
  }, []);

  const resetDialog = useCallback(() => {
    setShowSessionDialog(false);
  }, []);

  const attachTerminalToPane = useCallback(
    (terminalId: TerminalId) =>
      paneIntents.attachExistingTerminal({
        workspaceId,
        windowId,
        paneId,
        terminalId,
      }),
    [paneId, paneIntents, windowId, workspaceId],
  );

  const startSplit = useCallback(
    (direction: PaneSplitDirection) => {
      if (terminal?.capabilities?.supportsMultiplex && paneTerminalId !== undefined) {
        void paneIntents
          .splitPaneWithTerminal({
            workspaceId,
            windowId,
            paneId,
            direction,
            terminalId: paneTerminalId,
            configId: paneConfigId,
          })
          .catch((error) => reportError("Failed to split terminal", error));
        return;
      }
      const configId = paneConfigId ?? terminal?.configId;
      if (!configId) {
        reportError(
          "Failed to split terminal",
          new Error("This pane has no launch configuration to create another terminal from."),
        );
        return;
      }
      void paneSessionIntents
        .splitPaneWithSavedConfig({
          workspaceId,
          windowId,
          paneId,
          direction,
          configId,
        })
        .catch((error) => reportError("Failed to split terminal", error));
    },
    [
      paneConfigId,
      paneId,
      paneIntents,
      paneSessionIntents,
      paneTerminalId,
      reportError,
      terminal,
      windowId,
      workspaceId,
    ],
  );

  const startAttach = useCallback(() => {
    setShowSessionDialog(true);
  }, []);

  const selectSession = useCallback(
    async (terminalId: TerminalId) => {
      if (!startSubmitting()) return;
      try {
        await attachTerminalToPane(terminalId);
        resetDialog();
      } catch (error) {
        reportError(
          isApplicationError(error, "terminal-already-attached")
            ? "Terminal is already used in another window"
            : "Failed to attach terminal",
          error,
        );
      } finally {
        endSubmitting();
      }
    },
    [attachTerminalToPane, endSubmitting, reportError, resetDialog, startSubmitting],
  );

  const selectConfig = useCallback(
    async (configId: string) => {
      if (!startSubmitting()) return;
      try {
        await paneSessionIntents.attachSavedConfigToPane({
          workspaceId,
          windowId,
          paneId,
          configId,
        });
        resetDialog();
      } catch (error) {
        reportError(
          isApplicationError(error, "terminal-already-attached")
            ? "Terminal is already used in another window"
            : "Failed to create terminal",
          error,
        );
      } finally {
        endSubmitting();
      }
    },
    [
      endSubmitting,
      paneId,
      paneSessionIntents,
      reportError,
      resetDialog,
      startSubmitting,
      windowId,
      workspaceId,
    ],
  );

  const closeDialog = useCallback(() => {
    if (isSubmittingRef.current) return;
    resetDialog();
  }, [resetDialog]);

  return {
    attachTerminalToPane,
    closeDialog,
    isSubmitting,
    selectConfig,
    selectSession,
    showSessionDialog,
    startAttach,
    startSplit,
  };
}
