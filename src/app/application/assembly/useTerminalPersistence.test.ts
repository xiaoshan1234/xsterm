/** @vitest-environment jsdom */

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileOpenPrograms } from "../../../features/file-opening";
import { useTerminalPersistence } from "./useTerminalPersistence";

const mocks = vi.hoisted(() => ({
  loadGlobalLocalEcho: vi.fn(),
  persistGlobalLocalEcho: vi.fn(async () => undefined),
  loadKeybindingsOverrides: vi.fn(async () => undefined),
  persistKeybindingsOverrides: vi.fn(async () => undefined),
  loadFileOpenPrograms: vi.fn<() => Promise<FileOpenPrograms | undefined>>(async () => undefined),
  persistFileOpenPrograms: vi.fn(async () => undefined),
  loadSavedWorkspaces: vi.fn(async () => []),
  loadSavedWindowConfigs: vi.fn(async () => []),
  persistWorkspaces: vi.fn(async () => undefined),
  persistWindowConfigs: vi.fn(async () => undefined),
}));

function createOptions() {
  return {
    setSavedConfigs: vi.fn(),
    setGroups: vi.fn(),
    setNextGroupId: vi.fn(),
    setSavedWorkspaces: vi.fn(),
    setSavedWindowConfigs: vi.fn(),
    setGlobalLocalEcho: vi.fn(),
    setKeybindingsOverrides: vi.fn(),
    setFileOpenPrograms: vi.fn(),
    savedConfigs: [],
    groups: [],
    globalLocalEcho: false,
    keybindingsOverrides: [],
    fileOpenPrograms: { image: "", text: "", video: "" },
    nextGroupId: 1,
    launchConfigRepository: {
      loadConfigs: vi.fn(async () => []),
      loadGroups: vi.fn(async () => ({ groups: [], nextGroupId: 1 })),
      persistConfigs: vi.fn(async () => undefined),
      persistGroups: vi.fn(async () => undefined),
    },
    workspaceRepository: {
      loadWindowConfigs: mocks.loadSavedWindowConfigs,
      loadWorkspaces: mocks.loadSavedWorkspaces,
      persistWindowConfigs: mocks.persistWindowConfigs,
      persistWorkspaces: mocks.persistWorkspaces,
    },
    settingsRepository: {
      loadGlobalLocalEcho: mocks.loadGlobalLocalEcho,
      persistGlobalLocalEcho: mocks.persistGlobalLocalEcho,
      loadKeybindingsOverrides: mocks.loadKeybindingsOverrides,
      persistKeybindingsOverrides: mocks.persistKeybindingsOverrides,
      loadFileOpenPrograms: mocks.loadFileOpenPrograms,
      persistFileOpenPrograms: mocks.persistFileOpenPrograms,
    },
  };
}

describe("useTerminalPersistence", () => {
  beforeEach(() => {
    mocks.loadGlobalLocalEcho.mockReset().mockResolvedValue(false);
    mocks.persistGlobalLocalEcho.mockReset().mockResolvedValue(undefined);
    mocks.loadKeybindingsOverrides.mockReset().mockResolvedValue(undefined);
    mocks.persistKeybindingsOverrides.mockReset().mockResolvedValue(undefined);
    mocks.loadFileOpenPrograms.mockReset().mockResolvedValue(undefined);
    mocks.persistFileOpenPrograms.mockReset().mockResolvedValue(undefined);
    mocks.loadSavedWorkspaces.mockReset().mockResolvedValue([]);
    mocks.loadSavedWindowConfigs.mockReset().mockResolvedValue([]);
    mocks.persistWorkspaces.mockReset().mockResolvedValue(undefined);
    mocks.persistWindowConfigs.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not write the default setting before persisted settings finish loading", async () => {
    let resolveSettings: ((value: boolean) => void) | undefined;
    mocks.loadGlobalLocalEcho.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSettings = resolve;
        }),
    );
    const options = createOptions();

    const { result } = renderHook(() => useTerminalPersistence(options));

    expect(mocks.persistGlobalLocalEcho).not.toHaveBeenCalled();
    expect(result.current.isLoaded).toBe(false);

    await act(async () => {
      resolveSettings?.(true);
    });

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(options.setGlobalLocalEcho).toHaveBeenCalledWith(true);
    expect(mocks.persistGlobalLocalEcho).not.toHaveBeenCalled();
  });

  it("surfaces hydration failures instead of treating them as an empty workspace", async () => {
    mocks.loadGlobalLocalEcho.mockRejectedValue(new Error("settings unavailable"));
    const options = createOptions();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { result } = renderHook(() => useTerminalPersistence(options));

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.error).toBe("settings unavailable");
    expect(mocks.persistGlobalLocalEcho).not.toHaveBeenCalled();
  });

  it("hydrates and persists configured file opening programs", async () => {
    const savedPrograms = {
      image: "C:\\Apps\\image.exe",
      text: "C:\\Apps\\editor.exe",
      video: "C:\\Apps\\player.exe",
    };
    const updatedPrograms = { ...savedPrograms, text: "C:\\Apps\\notes.exe" };
    mocks.loadFileOpenPrograms.mockResolvedValue(savedPrograms);
    const options = createOptions();
    const { result, rerender } = renderHook(
      ({ fileOpenPrograms }) => useTerminalPersistence({ ...options, fileOpenPrograms }),
      { initialProps: { fileOpenPrograms: { image: "", text: "", video: "" } } },
    );

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(options.setFileOpenPrograms).toHaveBeenCalledWith(savedPrograms);
    expect(mocks.persistFileOpenPrograms).not.toHaveBeenCalled();

    rerender({ fileOpenPrograms: updatedPrograms });
    await waitFor(() =>
      expect(mocks.persistFileOpenPrograms).toHaveBeenCalledWith(updatedPrograms),
    );
  });

  it("surfaces workspace save failures and allows the error to be dismissed", async () => {
    mocks.persistWorkspaces.mockRejectedValueOnce(new Error("disk full"));
    const options = createOptions();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useTerminalPersistence(options));

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    act(() => {
      result.current.persistSavedWorkspaces([]);
    });

    await waitFor(() =>
      expect(result.current.saveError).toEqual({
        source: "workspace",
        operation: "save workspace snapshots",
        message: "disk full",
      }),
    );

    act(() => {
      result.current.clearSaveError();
    });
    expect(result.current.saveError).toBeNull();
  });
});
