import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  DEFAULT_COMMAND_NOTE_GROUP_ID,
  MAX_COMMAND_HISTORY_ENTRIES,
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
  const [historyQuery, setHistoryQueryState] = useState("");
  const [historyInputText, setHistoryInputText] = useState("");
  const [historyInputReplaceable, setHistoryInputReplaceable] = useState(true);

  const setHistoryQuery = useCallback((query: string) => {
    setHistoryQueryState(query);
  }, []);

  const syncHistoryInput = useCallback((input: string, isReplaceable: boolean) => {
    setHistoryQueryState(input);
    setHistoryInputText(input);
    setHistoryInputReplaceable(isReplaceable);
  }, []);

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

  const recordCommand = useCallback((command: string) => {
    const normalizedCommand = normalizeCommandNoteText(command);
    if (!normalizedCommand) return;
    const usedAt = Date.now();
    setData((current) => {
      const existingEntry = current.history.find((entry) => entry.command === normalizedCommand);
      const nextEntry = existingEntry
        ? {
            ...existingEntry,
            lastUsedAt: usedAt,
            useCount: existingEntry.useCount + 1,
          }
        : {
            id: createLocalId("history"),
            command: normalizedCommand,
            lastUsedAt: usedAt,
            useCount: 1,
          };
      return {
        ...current,
        history: [
          nextEntry,
          ...current.history.filter((entry) => entry.command !== normalizedCommand),
        ].slice(0, MAX_COMMAND_HISTORY_ENTRIES),
      };
    });
  }, []);

  const clearHistory = useCallback(() => {
    setData((current) => ({ ...current, history: [] }));
  }, []);

  const value = useMemo<CommandNotesContextValue>(
    () => ({
      groups: data.groups,
      notes: data.notes,
      history: data.history,
      historyQuery,
      historyInputText,
      historyInputReplaceable,
      setHistoryQuery,
      syncHistoryInput,
      addNote,
      removeNote,
      moveNote,
      addGroup,
      removeGroup,
      recordCommand,
      clearHistory,
    }),
    [
      addGroup,
      addNote,
      clearHistory,
      data.groups,
      data.history,
      data.notes,
      historyQuery,
      historyInputReplaceable,
      historyInputText,
      moveNote,
      recordCommand,
      removeGroup,
      removeNote,
      setHistoryQuery,
      syncHistoryInput,
    ],
  );

  return { data, setData, value };
}

function createLocalId(prefix: "note" | "group" | "history"): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  fallbackIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackIdCounter.toString(36)}`;
}
