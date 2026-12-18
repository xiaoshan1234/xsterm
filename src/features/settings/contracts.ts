import type { KeybindingActionId, KeybindingEntry } from "./keybindings/keybindingContracts";
import type { FileOpenCategory, FileOpenPrograms } from "../file-opening";

export interface SessionPreferencesContextType {
  globalLocalEcho: boolean;
  setGlobalLocalEcho: (enabled: boolean) => void;
  fileOpenPrograms: FileOpenPrograms;
  updateFileOpenProgram: (category: FileOpenCategory, program: string) => void;
  keybindings: KeybindingEntry[];
  updateKeybinding: (actionId: KeybindingActionId, entry: KeybindingEntry) => void;
  resetKeybinding: (actionId: KeybindingActionId) => void;
  resetAllKeybindings: () => void;
}
