import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { TerminalId } from "../../../models";
import { ApplicationBootstrapScreen } from "../../ApplicationBootstrapScreen";
import { useCommandNotesPersistence } from "../../../features/command-notes";
import { ApplicationRuntimeProviders } from "./ApplicationRuntimeProviders";
import { usePaneIntentActions } from "./usePaneIntentActions";
import { usePaneSessionIntentActions } from "./usePaneSessionIntentActions";
import { useSavedLaunchConfigsValue } from "./useSavedLaunchConfigsValue";
import { useApplicationState } from "./useApplicationState";
import { useTauriListeners } from "./useTauriListeners";
import { useTerminalActions } from "./useTerminalActions";
import { useTerminalPersistence } from "./useTerminalPersistence";
import { useTerminalRuntimeValue } from "./useTerminalRuntimeValue";
import { useTmuxRuntimeValue } from "./useTmuxRuntimeValue";
import { useWorkspaceLayoutValue } from "./useWorkspaceLayoutValue";
import type { ApplicationPersistenceStatus } from "./ApplicationPersistenceStatusContext";
import type { ApplicationPersistenceSaveError } from "./types";
import type { SessionPreferencesContextType } from "./types";

export function ApplicationProvider({ children }: { children: ReactNode }) {
  const state = useApplicationState();
  const [commandNotesSaveError, setCommandNotesSaveError] = useState<{
    operation: string;
    message: string;
  } | null>(null);
  const [reportedSaveError, setReportedSaveError] =
    useState<ApplicationPersistenceSaveError | null>(null);
  const reportCommandNotesSaveError = useCallback((operation: string, cause: unknown) => {
    console.error(`Failed to ${operation}:`, cause);
    setCommandNotesSaveError({
      operation,
      message: cause instanceof Error ? cause.message : String(cause),
    });
  }, []);
  const commandNotesPersistence = useCommandNotesPersistence({
    data: state.commandNotes.data,
    setData: state.commandNotes.setData,
    onSaveError: reportCommandNotesSaveError,
  });
  const reportSaveError = useCallback(
    (source: ApplicationPersistenceSaveError["source"], operation: string, cause: unknown) => {
      console.error(`Failed to ${operation}:`, cause);
      setReportedSaveError({
        source,
        operation,
        message: cause instanceof Error ? cause.message : String(cause),
      });
    },
    [],
  );
  const persistence = useTerminalPersistence({
    setSavedConfigs: state.launchConfig.setSavedConfigs,
    setGroups: state.launchConfig.setGroups,
    setNextGroupId: state.launchConfig.setNextGroupId,
    setSavedWorkspaces: state.workspace.setSavedWorkspaces,
    setSavedWindowConfigs: state.workspace.setSavedWindowConfigs,
    setGlobalLocalEcho: state.preferences.setGlobalLocalEcho,
    setKeybindingsOverrides: state.preferences.setKeybindingsOverrides,
    setFileOpenPrograms: state.preferences.setFileOpenPrograms,
    savedConfigs: state.launchConfig.savedConfigs,
    groups: state.launchConfig.groups,
    globalLocalEcho: state.preferences.globalLocalEcho,
    keybindingsOverrides: state.preferences.keybindingsOverrides,
    fileOpenPrograms: state.preferences.fileOpenPrograms,
    nextGroupId: state.launchConfig.nextGroupId,
  });
  const actions = useTerminalActions({ state, persistence });
  const paneIntents = usePaneIntentActions({
    state: {
      terminals: state.terminal.terminals,
      workspaces: state.workspace.workspaces,
    },
    actions,
  });
  const paneSessionIntents = usePaneSessionIntentActions({
    actions,
    workspaceIntents: paneIntents,
  });
  const loadError = persistence.error ?? commandNotesPersistence.error;
  const isLoaded = persistence.isLoaded && commandNotesPersistence.isLoaded;
  useTauriListeners(state, isLoaded);

  const getTerminalSize = useCallback(
    (terminalId: TerminalId) => state.terminal.terminalSizesRef.current.get(terminalId),
    [state.terminal.terminalSizesRef],
  );
  const terminalPersistenceSaveError = persistence.saveError;
  const clearTerminalPersistenceSaveError = persistence.clearSaveError;
  const persistenceStatus = useMemo<ApplicationPersistenceStatus>(
    () => ({
      saveError:
        terminalPersistenceSaveError ??
        (commandNotesSaveError
          ? {
              source: "command-notes",
              ...commandNotesSaveError,
            }
          : null) ??
        reportedSaveError,
      clearSaveError: () => {
        clearTerminalPersistenceSaveError();
        setCommandNotesSaveError(null);
        setReportedSaveError(null);
      },
      reportSaveError,
    }),
    [
      clearTerminalPersistenceSaveError,
      commandNotesSaveError,
      reportSaveError,
      reportedSaveError,
      terminalPersistenceSaveError,
    ],
  );
  const preferences = useMemo<SessionPreferencesContextType>(
    () => ({
      globalLocalEcho: state.preferences.globalLocalEcho,
      setGlobalLocalEcho: state.preferences.setGlobalLocalEcho,
      fileOpenPrograms: state.preferences.fileOpenPrograms,
      updateFileOpenProgram: state.preferences.updateFileOpenProgram,
      keybindings: state.preferences.keybindings,
      updateKeybinding: state.preferences.updateKeybinding,
      resetKeybinding: state.preferences.resetKeybinding,
      resetAllKeybindings: state.preferences.resetAllKeybindings,
    }),
    [
      state.preferences.globalLocalEcho,
      state.preferences.fileOpenPrograms,
      state.preferences.keybindings,
      state.preferences.resetAllKeybindings,
      state.preferences.resetKeybinding,
      state.preferences.setGlobalLocalEcho,
      state.preferences.updateFileOpenProgram,
      state.preferences.updateKeybinding,
    ],
  );
  const savedLaunchConfigs = useSavedLaunchConfigsValue({ state, actions });
  const terminalRuntime = useTerminalRuntimeValue({
    state,
    actions,
    getTerminalSize,
  });
  const tmuxRuntime = useTmuxRuntimeValue({ state, actions });
  const workspaceLayout = useWorkspaceLayoutValue({ state, actions });

  if (loadError || !isLoaded) {
    return <ApplicationBootstrapScreen error={loadError ?? undefined} />;
  }

  return (
    <ApplicationRuntimeProviders
      commandNotes={state.commandNotes.value}
      persistenceStatus={persistenceStatus}
      preferences={preferences}
      savedLaunchConfigs={savedLaunchConfigs}
      terminalRuntime={terminalRuntime}
      tmuxRuntime={tmuxRuntime}
      workspaceLayout={workspaceLayout}
      paneIntents={paneIntents}
      paneSessionIntents={paneSessionIntents}
    >
      {children}
    </ApplicationRuntimeProviders>
  );
}
