/** @vitest-environment jsdom */

import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { TextSenderRepository } from "../persistence/textSenderRepository";
import {
  createDefaultTextSenderState,
  type TextSenderState,
} from "../persistence/textSenderStorage";
import {
  DEFAULT_TEXT_SENDER_TAB_ID,
  createDefaultTextSenderTab,
  type TextSenderTab,
} from "../viewModels/textSenderViewModel";
import { useTextSenderPersistence } from "./useTextSenderPersistence";

function ignorePersistenceError(_operation: string, _cause: unknown): void {}

function createRepository(initialState: TextSenderState) {
  const repository = {
    load: vi.fn(async () => structuredClone(initialState)),
    persist: vi.fn(async () => undefined),
  } satisfies TextSenderRepository;
  return repository;
}

function useHarness(
  repository: TextSenderRepository,
  onPersistenceError: (operation: string, cause: unknown) => void = ignorePersistenceError,
) {
  const [tabs, setTabs] = useState<TextSenderTab[]>([createDefaultTextSenderTab()]);
  const [activeTabId, setActiveTabId] = useState(DEFAULT_TEXT_SENDER_TAB_ID);
  const status = useTextSenderPersistence({
    enabled: true,
    tabs,
    activeTabId,
    setTabs,
    setActiveTabId,
    repository,
    onPersistenceError,
  });
  return {
    activeTabId,
    setActiveTabId,
    setTabs,
    status,
    tabs,
  };
}

describe("useTextSenderPersistence", () => {
  it("hydrates saved tabs and persists edited content after the debounce delay", async () => {
    const savedState: TextSenderState = {
      version: 1,
      activeTabId: "sender-tab-3",
      tabs: [
        { id: "sender-tab-2", title: "Commands", text: "git status\n" },
        { id: "sender-tab-3", title: "Notes", text: "keep me" },
      ],
    };
    const repository = createRepository(savedState);
    const { result } = renderHook(() => useHarness(repository));

    await waitFor(() => expect(result.current.status.isLoaded).toBe(true));
    const expectedTabs = [
      createDefaultTextSenderTab(),
      ...savedState.tabs.filter((tab) => tab.id !== DEFAULT_TEXT_SENDER_TAB_ID),
    ];
    expect(result.current.tabs).toEqual(expectedTabs);
    expect(result.current.activeTabId).toBe("sender-tab-3");
    expect(repository.persist).not.toHaveBeenCalled();

    const nextTabs = result.current.tabs.map((tab) =>
      tab.id === "sender-tab-3" ? { ...tab, text: "updated content" } : tab,
    );
    act(() => result.current.setTabs(nextTabs));

    await waitFor(() => expect(repository.persist).toHaveBeenCalledTimes(1));
    expect(repository.persist).toHaveBeenCalledWith({
      version: 1,
      tabs: nextTabs,
      activeTabId: "sender-tab-3",
    });
  });

  it("flushes a pending edit when the sender unmounts", async () => {
    const savedState = createDefaultTextSenderState();
    const repository = createRepository(savedState);
    const { result, unmount } = renderHook(() => useHarness(repository));

    await waitFor(() => expect(result.current.status.isLoaded).toBe(true));
    const nextTabs = [{ ...result.current.tabs[0], text: "flush immediately" }];
    act(() => result.current.setTabs(nextTabs));
    unmount();

    expect(repository.persist).toHaveBeenCalledWith({
      version: 1,
      tabs: nextTabs,
      activeTabId: DEFAULT_TEXT_SENDER_TAB_ID,
    });
  });

  it("does not overwrite persisted data after a load error", async () => {
    const repository = {
      load: vi.fn(async () => {
        throw new Error("corrupted data");
      }),
      persist: vi.fn(async () => undefined),
    } satisfies TextSenderRepository;
    const onPersistenceError = vi.fn();
    const { result, unmount } = renderHook(() => useHarness(repository, onPersistenceError));

    await waitFor(() => expect(result.current.status.isLoaded).toBe(true));
    expect(result.current.status.error).toBe("corrupted data");
    expect(onPersistenceError).toHaveBeenCalledWith("load Sender state", expect.any(Error));

    act(() => result.current.setTabs([{ ...result.current.tabs[0], text: "do not overwrite" }]));
    unmount();
    expect(repository.persist).not.toHaveBeenCalled();
  });
});
