import { useCallback } from "react";
import { useSessionPreferences } from "../../../features/settings";
import { fileOpeningActions, type SessionFileOpener } from "../../../features/file-opening";

export function useFileOpenAction(): SessionFileOpener {
  const { fileOpenPrograms } = useSessionPreferences();

  return useCallback(
    (terminalId, path) => fileOpeningActions.openFile(terminalId, path, fileOpenPrograms),
    [fileOpenPrograms],
  );
}
