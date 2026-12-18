import { useCallback, useEffect, useRef, useState } from "react";
import {
  launchConfigRepository as defaultLaunchConfigRepository,
  useLaunchConfigPersistence,
  type LaunchConfigRepository,
} from "../../../features/launch-config";
import {
  settingsRepository as defaultSettingsRepository,
  type SettingsRepository,
  type KeybindingEntry,
} from "../../../features/settings";
import type { FileOpenPrograms } from "../../../features/file-opening";
import {
  workspaceRepository as defaultWorkspaceRepository,
  type WorkspaceRepository,
} from "../../../features/workspace";
import type { SavedTerminalConfig, TerminalGroup } from "../../../features/launch-config";
import type { SavedWindowConfig, SavedWorkspace } from "../../../features/workspace";
import type { ApplicationPersistence, ApplicationPersistenceSaveError } from "./types";

interface UseApplicationPersistenceOptions {
  setSavedConfigs: (
    value: SavedTerminalConfig[] | ((prev: SavedTerminalConfig[]) => SavedTerminalConfig[]),
  ) => void;
  setGroups: (value: TerminalGroup[] | ((prev: TerminalGroup[]) => TerminalGroup[])) => void;
  setNextGroupId: (value: number | ((prev: number) => number)) => void;
  setSavedWorkspaces: (
    value: SavedWorkspace[] | ((prev: SavedWorkspace[]) => SavedWorkspace[]),
  ) => void;
  setSavedWindowConfigs: (
    value: SavedWindowConfig[] | ((prev: SavedWindowConfig[]) => SavedWindowConfig[]),
  ) => void;
  setGlobalLocalEcho: (value: boolean | ((prev: boolean) => boolean)) => void;
  setKeybindingsOverrides: (
    value: KeybindingEntry[] | ((prev: KeybindingEntry[]) => KeybindingEntry[]),
  ) => void;
  setFileOpenPrograms: (
    value: FileOpenPrograms | ((prev: FileOpenPrograms) => FileOpenPrograms),
  ) => void;
  savedConfigs: SavedTerminalConfig[];
  groups: TerminalGroup[];
  globalLocalEcho: boolean;
  keybindingsOverrides: KeybindingEntry[];
  fileOpenPrograms: FileOpenPrograms;
  nextGroupId: number;
  launchConfigRepository?: LaunchConfigRepository;
  workspaceRepository?: WorkspaceRepository;
  settingsRepository?: SettingsRepository;
}

export function useTerminalPersistence({
  setSavedConfigs,
  setGroups,
  setNextGroupId,
  setSavedWorkspaces,
  setSavedWindowConfigs,
  setGlobalLocalEcho,
  setKeybindingsOverrides,
  setFileOpenPrograms,
  savedConfigs,
  groups,
  globalLocalEcho,
  keybindingsOverrides,
  fileOpenPrograms,
  nextGroupId,
  launchConfigRepository: launchRepository = defaultLaunchConfigRepository,
  workspaceRepository: workspaceRepo = defaultWorkspaceRepository,
  settingsRepository: settingsRepo = defaultSettingsRepository,
}: UseApplicationPersistenceOptions): ApplicationPersistence {
  const [isWorkspaceDataLoaded, setIsWorkspaceDataLoaded] = useState(false);
  const [isSettingsLoaded, setIsSettingsLoaded] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<ApplicationPersistenceSaveError | null>(null);
  const skipInitialSettingsPersistRef = useRef(true);
  const reportSaveError = useCallback(
    (source: ApplicationPersistenceSaveError["source"], operation: string, cause: unknown) => {
      console.error(`Failed to ${operation}:`, cause);
      setSaveError({
        source,
        operation,
        message: cause instanceof Error ? cause.message : String(cause),
      });
    },
    [],
  );
  const reportLaunchConfigSaveError = useCallback(
    (operation: string, cause: unknown) => {
      reportSaveError("launch-config", operation, cause);
    },
    [reportSaveError],
  );
  const launchConfigPersistence = useLaunchConfigPersistence({
    setSavedConfigs,
    setGroups,
    setNextGroupId,
    savedConfigs,
    groups,
    nextGroupId,
    repository: launchRepository,
    onSaveError: reportLaunchConfigSaveError,
  });

  const persistSavedWorkspaces = useCallback(
    (workspacesData: SavedWorkspace[]) => {
      void workspaceRepo.persistWorkspaces(workspacesData).catch((cause) => {
        reportSaveError("workspace", "save workspace snapshots", cause);
      });
    },
    [reportSaveError, workspaceRepo],
  );

  const persistSavedWindowConfigs = useCallback(
    (configs: SavedWindowConfig[]) => {
      void workspaceRepo.persistWindowConfigs(configs).catch((cause) => {
        reportSaveError("workspace", "save window configurations", cause);
      });
    },
    [reportSaveError, workspaceRepo],
  );

  useEffect(() => {
    let isCancelled = false;
    const init = async () => {
      try {
        const [workspacesData, windowConfigs] = await Promise.all([
          workspaceRepo.loadWorkspaces(),
          workspaceRepo.loadWindowConfigs(),
        ]);
        if (isCancelled) return;
        setSavedWorkspaces(workspacesData);
        setSavedWindowConfigs(windowConfigs);
      } catch (cause) {
        if (!isCancelled) {
          setWorkspaceError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        if (!isCancelled) setIsWorkspaceDataLoaded(true);
      }
    };
    void init();
    return () => {
      isCancelled = true;
    };
  }, [setSavedWorkspaces, setSavedWindowConfigs, workspaceRepo]);

  useEffect(() => {
    let isCancelled = false;
    const loadSettings = async () => {
      try {
        const [savedGlobalEcho, savedKeybindings, savedFileOpenPrograms] = await Promise.all([
          settingsRepo.loadGlobalLocalEcho(),
          settingsRepo.loadKeybindingsOverrides(),
          settingsRepo.loadFileOpenPrograms(),
        ]);
        if (!isCancelled) {
          if (savedGlobalEcho !== undefined) {
            setGlobalLocalEcho(savedGlobalEcho);
          }
          if (savedKeybindings !== undefined) {
            setKeybindingsOverrides(savedKeybindings);
          }
          if (savedFileOpenPrograms !== undefined) {
            setFileOpenPrograms(savedFileOpenPrograms);
          }
        }
      } catch (e) {
        console.error("Failed to load global settings:", e);
        if (!isCancelled) {
          setSettingsError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!isCancelled) setIsSettingsLoaded(true);
      }
    };
    void loadSettings();
    return () => {
      isCancelled = true;
    };
  }, [setFileOpenPrograms, setGlobalLocalEcho, setKeybindingsOverrides, settingsRepo]);

  useEffect(() => {
    if (!isSettingsLoaded) return;
    if (skipInitialSettingsPersistRef.current) {
      skipInitialSettingsPersistRef.current = false;
      return;
    }
    let cancelled = false;
    const persist = async () => {
      try {
        if (!cancelled) {
          await Promise.all([
            settingsRepo.persistGlobalLocalEcho(globalLocalEcho),
            settingsRepo.persistKeybindingsOverrides(keybindingsOverrides),
            settingsRepo.persistFileOpenPrograms(fileOpenPrograms),
          ]);
        }
      } catch (e) {
        if (!cancelled) {
          reportSaveError("settings", "save terminal preferences", e);
        }
      }
    };
    persist();
    return () => {
      cancelled = true;
    };
  }, [
    fileOpenPrograms,
    globalLocalEcho,
    isSettingsLoaded,
    keybindingsOverrides,
    reportSaveError,
    settingsRepo,
  ]);

  const clearSaveError = useCallback(() => {
    setSaveError(null);
  }, []);

  return {
    ...launchConfigPersistence,
    isLoaded: launchConfigPersistence.isLoaded && isWorkspaceDataLoaded && isSettingsLoaded,
    error: launchConfigPersistence.error ?? workspaceError ?? settingsError,
    saveError,
    clearSaveError,
    persistSavedWorkspaces,
    persistSavedWindowConfigs,
  };
}
