import type { Terminal } from "../../../features/terminal";
import type { TerminalId, WorkspaceId } from "../../../models";
import type { SavedWorkspace, Workspace } from "../contracts";
import { useSavedWorkspaceActions } from "./useSavedWorkspaceActions";

interface UsePersistenceActionsDeps {
  savedWorkspaces: SavedWorkspace[];
  workspacesRef: React.MutableRefObject<Workspace[]>;
  terminalsRef: React.MutableRefObject<Terminal[]>;
  setWorkspaces: React.Dispatch<React.SetStateAction<Workspace[]>>;
  setActiveWorkspaceId: React.Dispatch<React.SetStateAction<WorkspaceId | null>>;
  setSavedWorkspaces: React.Dispatch<React.SetStateAction<SavedWorkspace[]>>;
  setTerminals: React.Dispatch<React.SetStateAction<Terminal[]>>;
  establishingTerminalsRef: React.MutableRefObject<Set<TerminalId>>;
  persistSavedWorkspaces: (workspacesData: SavedWorkspace[]) => void;
  openFromConfigInternal: (configId: string) => Promise<Terminal>;
  closeTerminal: (terminalId: TerminalId) => Promise<void>;
}

export function usePersistenceActions(deps: UsePersistenceActionsDeps) {
  return useSavedWorkspaceActions(deps);
}
