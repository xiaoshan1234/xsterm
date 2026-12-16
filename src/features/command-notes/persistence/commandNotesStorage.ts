import { getJsonStore } from "../../../infra/storage";
import {
  COMMAND_NOTES_SCHEMA_VERSION,
  DEFAULT_COMMAND_NOTE_GROUP_ID,
  DEFAULT_COMMAND_NOTE_GROUP_NAME,
  createEmptyCommandNotesData,
  normalizeCommandNoteText,
  type CommandNote,
  type CommandNoteGroup,
  type CommandNotesData,
} from "../contracts";

const commandNotesStore = getJsonStore("command-notes.json");
const COMMAND_NOTES_KEY = "commandNotes";

export async function loadCommandNotesStrict(): Promise<CommandNotesData> {
  const raw = await commandNotesStore.get<unknown>(COMMAND_NOTES_KEY);
  return parseCommandNotesData(raw);
}

export async function persistCommandNotesStrict(data: CommandNotesData): Promise<void> {
  await commandNotesStore.set<CommandNotesData>(COMMAND_NOTES_KEY, {
    version: COMMAND_NOTES_SCHEMA_VERSION,
    groups: data.groups.map((group) => ({ ...group })),
    notes: data.notes.map((note) => ({ ...note })),
  });
}

export function parseCommandNotesData(raw: unknown): CommandNotesData {
  if (raw === undefined || raw === null) {
    return createEmptyCommandNotesData();
  }
  if (!isRecord(raw) || raw.version !== COMMAND_NOTES_SCHEMA_VERSION) {
    throw new Error("Unsupported command notes data");
  }
  if (!Array.isArray(raw.groups) || !Array.isArray(raw.notes)) {
    throw new Error("Invalid command notes data");
  }

  const groups: CommandNoteGroup[] = [
    {
      id: DEFAULT_COMMAND_NOTE_GROUP_ID,
      name: DEFAULT_COMMAND_NOTE_GROUP_NAME,
    },
  ];
  const groupIds = new Set([DEFAULT_COMMAND_NOTE_GROUP_ID]);

  for (const rawGroup of raw.groups) {
    if (!isRecord(rawGroup) || typeof rawGroup.id !== "string") continue;
    const id = rawGroup.id.trim();
    const name = typeof rawGroup.name === "string" ? rawGroup.name.trim() : "";
    if (!id || id === DEFAULT_COMMAND_NOTE_GROUP_ID || !name || groupIds.has(id)) continue;
    groupIds.add(id);
    groups.push({ id, name });
  }

  const notes: CommandNote[] = [];
  const noteIds = new Set<string>();
  for (const rawNote of raw.notes) {
    if (!isRecord(rawNote) || typeof rawNote.id !== "string") continue;
    const id = rawNote.id.trim();
    const command =
      typeof rawNote.command === "string" ? normalizeCommandNoteText(rawNote.command) : null;
    if (!id || !command || noteIds.has(id)) continue;
    const rawGroupId = typeof rawNote.groupId === "string" ? rawNote.groupId.trim() : "";
    const groupId = groupIds.has(rawGroupId) ? rawGroupId : DEFAULT_COMMAND_NOTE_GROUP_ID;
    noteIds.add(id);
    notes.push({ id, command, groupId });
  }

  return {
    version: COMMAND_NOTES_SCHEMA_VERSION,
    groups,
    notes,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
