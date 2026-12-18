import { getJsonStore } from "../../../infra/storage";
import type { FileOpenPrograms } from "../../file-opening";
import { sanitizeKeybindingOverrides } from "../keybindings/keybindingResolution";
import type { KeybindingsConfig, KeybindingEntry } from "../keybindings/keybindingContracts";

const settingsStore = getJsonStore("settings.json");
const GLOBAL_LOCAL_ECHO_KEY = "globalLocalEcho";
const KEYBINDINGS_KEY = "keybindings";
const FILE_OPEN_PROGRAMS_KEY = "fileOpenPrograms";

export async function loadGlobalLocalEcho(): Promise<boolean | undefined> {
  return settingsStore.get<boolean>(GLOBAL_LOCAL_ECHO_KEY);
}

export async function persistGlobalLocalEcho(value: boolean): Promise<void> {
  await settingsStore.set(GLOBAL_LOCAL_ECHO_KEY, value);
}

export async function loadKeybindingsOverrides(): Promise<KeybindingEntry[] | undefined> {
  const raw = await settingsStore.get<Partial<KeybindingsConfig>>(KEYBINDINGS_KEY);
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (!Array.isArray(raw.overrides)) {
    return undefined;
  }
  return sanitizeKeybindingOverrides(raw.overrides);
}

export async function persistKeybindingsOverrides(overrides: KeybindingEntry[]): Promise<void> {
  const config: KeybindingsConfig = { version: 1, overrides };
  await settingsStore.set(KEYBINDINGS_KEY, config);
}

export async function loadFileOpenPrograms(): Promise<FileOpenPrograms | undefined> {
  const raw = await settingsStore.get<unknown>(FILE_OPEN_PROGRAMS_KEY);
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid file opener settings");
  }

  const record = raw as Record<string, unknown>;
  return {
    image: readProgramPath(record.image),
    text: readProgramPath(record.text),
    video: readProgramPath(record.video),
  };
}

export async function persistFileOpenPrograms(programs: FileOpenPrograms): Promise<void> {
  await settingsStore.set(FILE_OPEN_PROGRAMS_KEY, {
    image: programs.image.trim(),
    text: programs.text.trim(),
    video: programs.video.trim(),
  });
}

function readProgramPath(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
