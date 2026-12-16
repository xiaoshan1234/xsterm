import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  DEFAULT_COMMAND_NOTE_GROUP_ID,
  createEmptyCommandNotesData,
  normalizeCommandNoteText,
  type CommandNotesContextValue,
  type CommandNotesData,
} from "../contracts";

export interface CommandNotesStateController {
  data: CommandNotesData;
  setData: Dispatch<SetStateAction<CommandNotesData>>;
  value: CommandNotesContextValue;
}

let fallbackIdCounter = 0;

export function useCommandNotesState(): CommandNotesStateController {
  const [data, setData] = useState(createEmptyCommandNotesData);

  const addNote = useCallback((command: string, groupId: string) => {
    const normalizedCommand = normalizeCommandNoteText(command);
    if (!normalizedCommand) return;
    const noteId = createLocalId("note");

    setData((current) => ({
      ...current,
      notes: [
        {
          id: noteId,
          command: normalizedCommand,
          groupId: current.groups.some((group) => group.id === groupId)
            ? groupId
            : DEFAULT_COMMAND_NOTE_GROUP_ID,
        },
        ...current.notes,
      ],
    }));
  }, []);

  const removeNote = useCallback((noteId: string) => {
    setData((current) => ({
      ...current,
      notes: current.notes.filter((note) => note.id !== noteId),
    }));
  }, []);

  const moveNote = useCallback((noteId: string, groupId: string) => {
    setData((current) => {
      if (!current.groups.some((group) => group.id === groupId)) return current;
      return {
        ...current,
        notes: current.notes.map((note) => (note.id === noteId ? { ...note, groupId } : note)),
      };
    });
  }, []);

  const addGroup = useCallback((name: string) => {
    const normalizedName = name.trim();
    if (!normalizedName) return;
    const groupId = createLocalId("group");

    setData((current) => {
      const isDuplicate = current.groups.some(
        (group) => group.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase(),
      );
      if (isDuplicate) return current;
      return {
        ...current,
        groups: [...current.groups, { id: groupId, name: normalizedName }],
      };
    });
  }, []);

  const removeGroup = useCallback((groupId: string) => {
    if (groupId === DEFAULT_COMMAND_NOTE_GROUP_ID) return;
    setData((current) => {
      if (!current.groups.some((group) => group.id === groupId)) return current;
      return {
        ...current,
        groups: current.groups.filter((group) => group.id !== groupId),
        notes: current.notes.map((note) =>
          note.groupId === groupId ? { ...note, groupId: DEFAULT_COMMAND_NOTE_GROUP_ID } : note,
        ),
      };
    });
  }, []);

  const value = useMemo<CommandNotesContextValue>(
    () => ({
      groups: data.groups,
      notes: data.notes,
      addNote,
      removeNote,
      moveNote,
      addGroup,
      removeGroup,
    }),
    [addGroup, addNote, data.groups, data.notes, moveNote, removeGroup, removeNote],
  );

  return { data, setData, value };
}

function createLocalId(prefix: "note" | "group"): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  fallbackIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackIdCounter.toString(36)}`;
}
