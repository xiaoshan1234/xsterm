import type { LaunchConfigId } from "../../../models";
import type { SavedWorkspace, Workspace } from "../contracts";

export interface WorkspaceManagerItemViewData {
  configId: LaunchConfigId;
  name: string;
  windowCount: number;
  isLoaded: boolean;
}

export function selectWorkspaceManagerItems(
  savedWorkspaces: readonly SavedWorkspace[],
  liveWorkspaces: readonly Workspace[],
): readonly WorkspaceManagerItemViewData[] {
  const loadedNames = new Set(
    liveWorkspaces.flatMap((workspace) => [
      workspace.id,
      workspace.name,
      workspace.savedWorkspaceId,
    ]),
  );

  return savedWorkspaces.map((workspace) => ({
    configId: workspace.id,
    name: workspace.name,
    windowCount: workspace.windows.length,
    isLoaded:
      loadedNames.has(workspace.id) ||
      liveWorkspaces.some(
        (liveWorkspace) =>
          liveWorkspace.savedWorkspaceId === workspace.id || liveWorkspace.name === workspace.name,
      ),
  }));
}
