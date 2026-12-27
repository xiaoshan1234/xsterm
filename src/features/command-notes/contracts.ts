export const COMMAND_NOTES_SCHEMA_VERSION = 1 as const;
export const DEFAULT_COMMAND_NOTE_GROUP_ID = "default";
export const DEFAULT_COMMAND_NOTE_GROUP_NAME = "default";
export const MAX_COMMAND_HISTORY_ENTRIES = 500;

export interface CommandNote {
  id: string;
  command: string;
  groupId: string;
}

export interface CommandNoteGroup {
  id: string;
  name: string;
}

export interface CommandHistoryEntry {
  id: string;
  command: string;
  lastUsedAt: number;
  useCount: number;
}

export interface CommandNotesData {
  version: typeof COMMAND_NOTES_SCHEMA_VERSION;
  groups: CommandNoteGroup[];
  notes: CommandNote[];
  history: CommandHistoryEntry[];
}

export interface CommandNotesContextValue {
  groups: readonly CommandNoteGroup[];
  notes: readonly CommandNote[];
  history: readonly CommandHistoryEntry[];
  historyQuery: string;
  historyInputText: string;
  historyInputReplaceable: boolean;
  setHistoryQuery: (query: string) => void;
  syncHistoryInput: (input: string, isReplaceable: boolean) => void;
  addNote: (command: string, groupId: string) => void;
  removeNote: (noteId: string) => void;
  moveNote: (noteId: string, groupId: string) => void;
  addGroup: (name: string) => void;
  removeGroup: (groupId: string) => void;
  recordCommand: (command: string) => void;
  clearHistory: () => void;
}

export function createEmptyCommandNotesData(): CommandNotesData {
  return {
    version: COMMAND_NOTES_SCHEMA_VERSION,
    groups: [
      {
        id: DEFAULT_COMMAND_NOTE_GROUP_ID,
        name: DEFAULT_COMMAND_NOTE_GROUP_NAME,
      },
    ],
    notes: [],
    history: [],
  };
}

export function normalizeCommandNoteText(command: string): string | null {
  const normalizedCommand = command.trim();
  if (!normalizedCommand || /[\r\n]/.test(normalizedCommand)) {
    return null;
  }
  return normalizedCommand;
}
