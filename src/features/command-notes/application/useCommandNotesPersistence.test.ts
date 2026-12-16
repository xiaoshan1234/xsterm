/** @vitest-environment jsdom */

import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createEmptyCommandNotesData } from "../contracts";
import { useCommandNotesPersistence } from "./useCommandNotesPersistence";

describe("useCommandNotesPersistence", () => {
  it("hydrates before writing and persists later changes", async () => {
    const initialData = createEmptyCommandNotesData();
    const savedData = {
      ...createEmptyCommandNotesData(),
      notes: [{ id: "saved", command: "pwd", groupId: "default" }],
    };
    const nextData = {
      ...savedData,
      notes: [...savedData.notes, { id: "next", command: "ls", groupId: "default" }],
    };
    const repository = {
      load: vi.fn(async () => savedData),
      persist: vi.fn(async () => undefined),
    };
    const setData = vi.fn();
    const { result, rerender } = renderHook(
      ({ data }) =>
        useCommandNotesPersistence({
          data,
          setData,
          repository,
        }),
      { initialProps: { data: initialData } },
    );

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(setData).toHaveBeenCalledWith(savedData);
    expect(repository.persist).not.toHaveBeenCalled();

    rerender({ data: nextData });
    await waitFor(() => expect(repository.persist).toHaveBeenCalledWith(nextData));
  });

  it("surfaces hydration errors instead of replacing saved notes with an empty state", async () => {
    const repository = {
      load: vi.fn(async () => {
        throw new Error("notes unavailable");
      }),
      persist: vi.fn(async () => undefined),
    };
    const { result } = renderHook(() =>
      useCommandNotesPersistence({
        data: createEmptyCommandNotesData(),
        setData: vi.fn(),
        repository,
      }),
    );

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.error).toBe("notes unavailable");
    expect(repository.persist).not.toHaveBeenCalled();
  });
});
