import type { ReactNode } from "react";
import {
  CommandNotesProvider,
  type CommandNotesContextValue,
} from "../../../features/command-notes";
import { LaunchConfigProvider } from "../../../features/launch-config";
import { SessionPreferencesProvider } from "../../../features/settings";
import { TerminalRuntimeProvider } from "../../../features/terminal";
import { TmuxRuntimeProvider } from "../../../features/tmux";
import {
  PaneIntentProvider,
  PaneSessionIntentProvider,
  WorkspaceProvider,
} from "../../../features/workspace";
import {
  ApplicationPersistenceStatusProvider,
  type ApplicationPersistenceStatus,
} from "./ApplicationPersistenceStatusContext";
import type {
  SavedLaunchConfigsContextType,
  SessionPreferencesContextType,
  TerminalRuntimeContextType,
  WorkspaceLayoutContextType,
} from "./types";
import type { TmuxRuntimeContextType } from "../../../features/tmux";
import type { PaneIntentActions, PaneSessionIntentActions } from "../../../features/workspace";

interface ApplicationRuntimeProvidersProps {
  commandNotes: CommandNotesContextValue;
  persistenceStatus: ApplicationPersistenceStatus;
  preferences: SessionPreferencesContextType;
  savedLaunchConfigs: SavedLaunchConfigsContextType;
  terminalRuntime: TerminalRuntimeContextType;
  tmuxRuntime: TmuxRuntimeContextType;
  workspaceLayout: WorkspaceLayoutContextType;
  paneIntents: PaneIntentActions;
  paneSessionIntents: PaneSessionIntentActions;
  children: ReactNode;
}

export function ApplicationRuntimeProviders({
  commandNotes,
  persistenceStatus,
  preferences,
  savedLaunchConfigs,
  terminalRuntime,
  tmuxRuntime,
  workspaceLayout,
  paneIntents,
  paneSessionIntents,
  children,
}: ApplicationRuntimeProvidersProps) {
  return (
    <ApplicationPersistenceStatusProvider value={persistenceStatus}>
      <CommandNotesProvider value={commandNotes}>
        <SessionPreferencesProvider value={preferences}>
          <LaunchConfigProvider value={savedLaunchConfigs}>
            <TerminalRuntimeProvider value={terminalRuntime}>
              <TmuxRuntimeProvider value={tmuxRuntime}>
                <WorkspaceProvider value={workspaceLayout}>
                  <PaneIntentProvider value={paneIntents}>
                    <PaneSessionIntentProvider value={paneSessionIntents}>
                      {children}
                    </PaneSessionIntentProvider>
                  </PaneIntentProvider>
                </WorkspaceProvider>
              </TmuxRuntimeProvider>
            </TerminalRuntimeProvider>
          </LaunchConfigProvider>
        </SessionPreferencesProvider>
      </CommandNotesProvider>
    </ApplicationPersistenceStatusProvider>
  );
}
