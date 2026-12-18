import {
  loadFileOpenPrograms,
  loadGlobalLocalEcho,
  loadKeybindingsOverrides,
  persistFileOpenPrograms,
  persistGlobalLocalEcho,
  persistKeybindingsOverrides,
} from "./settingsStorage";
import type { KeybindingEntry } from "../keybindings/keybindingContracts";
import type { FileOpenPrograms } from "../../file-opening";

export interface SettingsRepository {
  loadGlobalLocalEcho: () => Promise<boolean | undefined>;
  persistGlobalLocalEcho: (value: boolean) => Promise<void>;
  loadFileOpenPrograms: () => Promise<FileOpenPrograms | undefined>;
  persistFileOpenPrograms: (programs: FileOpenPrograms) => Promise<void>;
  loadKeybindingsOverrides: () => Promise<KeybindingEntry[] | undefined>;
  persistKeybindingsOverrides: (overrides: KeybindingEntry[]) => Promise<void>;
}

export const settingsRepository: SettingsRepository = {
  loadGlobalLocalEcho,
  persistGlobalLocalEcho,
  loadFileOpenPrograms,
  persistFileOpenPrograms,
  loadKeybindingsOverrides,
  persistKeybindingsOverrides,
};
