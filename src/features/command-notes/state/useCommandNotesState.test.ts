/** @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEFAULT_COMMAND_NOTE_GROUP_ID } from "../contracts";
import { useCommandNotesState } from "./useCommandNotesState";

describe("useCommandNotesState", () => {
  it("adds notes, creates groups, and moves notes between groups", () => {
    const { result } = renderHook(() => useCommandNotesState());

    act(() => {
      result.current.value.addGroup("Deploy");
    });
    const deployGroup = result.current.data.groups.find((group) => group.name === "Deploy");
    expect(deployGroup).toBeTruthy();

    act(() => {
      result.current.value.addNote("  npm run build  ", deployGroup!.id);
    });
    expect(result.current.data.notes).toMatchObject([
      { command: "npm run build", groupId: deployGroup!.id },
    ]);

    const noteId = result.current.data.notes[0].id;
    act(() => {
      result.current.value.moveNote(noteId, DEFAULT_COMMAND_NOTE_GROUP_ID);
    });
    expect(result.current.data.notes[0].groupId).toBe(DEFAULT_COMMAND_NOTE_GROUP_ID);
  });

  it("moves notes to Default before removing a custom group", () => {
    const { result } = renderHook(() => useCommandNotesState());

    act(() => {
      result.current.value.addGroup("Deploy");
    });
    const deployGroup = result.current.data.groups.find((group) => group.name === "Deploy")!;
    act(() => {
      result.current.value.addNote("deploy.sh", deployGroup.id);
      result.current.value.removeGroup(deployGroup.id);
    });

    expect(result.current.data.groups.map((group) => group.name)).toEqual(["Default"]);
    expect(result.current.data.notes[0].groupId).toBe(DEFAULT_COMMAND_NOTE_GROUP_ID);
  });

  it("keeps the default group and ignores duplicate group names", () => {
    const { result } = renderHook(() => useCommandNotesState());

    act(() => {
      result.current.value.addGroup("default");
      result.current.value.addGroup(" ");
      result.current.value.removeGroup(DEFAULT_COMMAND_NOTE_GROUP_ID);
    });

    expect(result.current.data.groups).toEqual([
      { id: DEFAULT_COMMAND_NOTE_GROUP_ID, name: "Default" },
    ]);
  });
});
