import type { SavedWorkspace } from "../contracts";
import { loadSavedWorkspacesStrict, persistWorkspacesStrict } from "./workspaceStorage";

export interface WorkspaceRepository {
  loadWorkspaces: () => Promise<SavedWorkspace[]>;
  persistWorkspaces: (workspaces: SavedWorkspace[]) => Promise<void>;
}

export const workspaceRepository: WorkspaceRepository = {
  loadWorkspaces: loadSavedWorkspacesStrict,
  persistWorkspaces: persistWorkspacesStrict,
};
