export const COMMAND_NOTES_SCHEMA_VERSION = 1 as const;
export const DEFAULT_COMMAND_NOTE_GROUP_ID = "default";
export const DEFAULT_COMMAND_NOTE_GROUP_NAME = "Default";

export interface CommandNote {
  id: string;
  command: string;
  groupId: string;
}

export interface CommandNoteGroup {
  id: string;
  name: string;
}

export interface CommandNotesData {
  version: typeof COMMAND_NOTES_SCHEMA_VERSION;
  groups: CommandNoteGroup[];
  notes: CommandNote[];
}

export interface CommandNotesContextValue {
  groups: readonly CommandNoteGroup[];
  notes: readonly CommandNote[];
  addNote: (command: string, groupId: string) => void;
  removeNote: (noteId: string) => void;
  moveNote: (noteId: string, groupId: string) => void;
  addGroup: (name: string) => void;
  removeGroup: (groupId: string) => void;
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
  };
}

export function normalizeCommandNoteText(command: string): string | null {
  const normalizedCommand = command.trim();
  if (!normalizedCommand || /[\r\n]/.test(normalizedCommand)) {
    return null;
  }
  return normalizedCommand;
}
