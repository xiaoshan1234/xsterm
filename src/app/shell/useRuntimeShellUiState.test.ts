/** @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useRuntimeShellUiState } from "./useRuntimeShellUiState";

describe("useRuntimeShellUiState", () => {
  it("selects the first pane target and clears stale selections", () => {
    const { result, rerender } = renderHook(
      ({ keys }: { keys: string[] }) => useRuntimeShellUiState(keys),
      { initialProps: { keys: ["pane-1", "pane-2"] } },
    );

    expect(result.current.selectedTargetKey).toBe("pane-1");

    act(() => result.current.setSelectedTargetKey("pane-2"));
    rerender({ keys: ["pane-1"] });
    expect(result.current.selectedTargetKey).toBe("pane-1");

    rerender({ keys: [] });
    expect(result.current.selectedTargetKey).toBe("");
  });

  it("toggles the left and bottom areas without coupling them", () => {
    const { result } = renderHook(() => useRuntimeShellUiState([]));

    act(() => result.current.toggleTool("terminal-manager"));
    expect(result.current.activeTool).toBe("terminal-manager");
    expect(result.current.isBottomAreaOpen).toBe(false);

    act(() => result.current.toggleBottomArea());
    expect(result.current.isBottomAreaOpen).toBe(true);
    expect(result.current.activeTool).toBe("terminal-manager");

    act(() => result.current.toggleTool("terminal-manager"));
    expect(result.current.activeTool).toBeNull();
  });

  it("restores the last left panel when reopening the left area", () => {
    const { result } = renderHook(() => useRuntimeShellUiState([]));

    act(() => result.current.toggleTool("files"));
    act(() => result.current.toggleToolPanel());
    expect(result.current.activeTool).toBeNull();

    act(() => result.current.toggleToolPanel());
    expect(result.current.activeTool).toBe("files");
  });

  it("keeps the find query when tools are switched or closed", () => {
    const { result } = renderHook(() => useRuntimeShellUiState([]));

    act(() => result.current.setFindQuery("needle"));
    act(() => result.current.toggleTool("find"));
    act(() => result.current.toggleTool("files"));
    act(() => result.current.toggleToolPanel());

    expect(result.current.activeTool).toBeNull();
    expect(result.current.findQuery).toBe("needle");
  });

  it("cycles tools in the persisted toolbar order", () => {
    const { result } = renderHook(() => useRuntimeShellUiState([]));

    act(() => result.current.setToolOrder(["bookmarks", "find"]));
    act(() => result.current.cycleTool(1));

    expect(result.current.activeTool).toBe("bookmarks");
  });

  it("toggles the right area independently", () => {
    const { result } = renderHook(() => useRuntimeShellUiState([]));

    expect(result.current.isRightAreaOpen).toBe(true);
    act(() => result.current.toggleRightArea());
    expect(result.current.isRightAreaOpen).toBe(false);
    expect(result.current.isBottomAreaOpen).toBe(false);
  });

  it("tracks the selected bottom-area tab", () => {
    const { result } = renderHook(() => useRuntimeShellUiState([]));

    expect(result.current.activeBottomAreaTabId).toBe("sender");

    act(() => result.current.setActiveBottomAreaTabId("bottom-terminal"));
    expect(result.current.activeBottomAreaTabId).toBe("bottom-terminal");

    act(() => result.current.openBottomArea());
    expect(result.current.isBottomAreaOpen).toBe(true);
    expect(result.current.activeBottomAreaTabId).toBe("sender");
  });
});
