import { describe, expect, it } from "vitest";
import { DEFAULT_COMMAND_NOTE_GROUP_ID, DEFAULT_COMMAND_NOTE_GROUP_NAME } from "../contracts";
import { parseCommandNotesData } from "./commandNotesStorage";

describe("parseCommandNotesData", () => {
  it("creates the required default group when no data has been saved", () => {
    expect(parseCommandNotesData(undefined)).toEqual({
      version: 1,
      groups: [{ id: DEFAULT_COMMAND_NOTE_GROUP_ID, name: DEFAULT_COMMAND_NOTE_GROUP_NAME }],
      notes: [],
    });
  });

  it("restores the default group and moves orphaned notes into it", () => {
    const parsed = parseCommandNotesData({
      version: 1,
      groups: [
        { id: "deploy", name: "Deploy" },
        { id: "deploy", name: "Duplicate" },
        { id: "", name: "Invalid" },
      ],
      notes: [
        { id: "note-1", command: "git status", groupId: "missing" },
        { id: "note-1", command: "duplicate", groupId: "deploy" },
        { id: "note-2", command: "npm run build", groupId: "deploy" },
        { id: "note-3", command: "echo first\necho second", groupId: "default" },
      ],
    });

    expect(parsed).toEqual({
      version: 1,
      groups: [
        { id: DEFAULT_COMMAND_NOTE_GROUP_ID, name: DEFAULT_COMMAND_NOTE_GROUP_NAME },
        { id: "deploy", name: "Deploy" },
      ],
      notes: [
        { id: "note-1", command: "git status", groupId: DEFAULT_COMMAND_NOTE_GROUP_ID },
        { id: "note-2", command: "npm run build", groupId: "deploy" },
      ],
    });
  });

  it("rejects unsupported persisted schemas instead of discarding the notes", () => {
    expect(() =>
      parseCommandNotesData({
        version: 2,
        groups: [],
        notes: [],
      }),
    ).toThrow("Unsupported command notes data");
    expect(() =>
      parseCommandNotesData({
        version: 1,
        groups: [],
      }),
    ).toThrow("Invalid command notes data");
  });
});
