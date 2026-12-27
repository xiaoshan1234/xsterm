import { useCallback, useEffect, useRef, useState } from "react";
import type { BottomAreaTabId, ToolId } from "./types";
import { useToolbarOrder } from "./useToolbarOrder";

export function useRuntimeShellUiState(paneTargetKeys: readonly string[]) {
  const { setToolOrder, toolOrder } = useToolbarOrder();
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [isRightAreaOpen, setIsRightAreaOpen] = useState(true);
  const [isBottomAreaOpen, setIsBottomAreaOpen] = useState(false);
  const [activeBottomAreaTabId, setActiveBottomAreaTabId] = useState<BottomAreaTabId>("sender");
  const [findQuery, setFindQuery] = useState("");
  const [selectedTargetKey, setSelectedTargetKey] = useState("");
  const lastToolRef = useRef<ToolId>("terminal-manager");

  useEffect(() => {
    if (paneTargetKeys.length > 0 && !paneTargetKeys.includes(selectedTargetKey)) {
      setSelectedTargetKey(paneTargetKeys[0]);
    } else if (paneTargetKeys.length === 0 && selectedTargetKey) {
      setSelectedTargetKey("");
    }
  }, [paneTargetKeys, selectedTargetKey]);

  const toggleTool = useCallback((tool: ToolId) => {
    setActiveTool((currentTool) => {
      if (currentTool !== null && currentTool !== tool) {
        lastToolRef.current = currentTool;
      }
      const nextTool = currentTool === tool ? null : tool;
      if (nextTool !== null) {
        lastToolRef.current = nextTool;
      }
      return nextTool;
    });
  }, []);

  const toggleToolPanel = useCallback(() => {
    setActiveTool((currentTool) => (currentTool === null ? lastToolRef.current : null));
  }, []);

  const cycleTool = useCallback(
    (step: 1 | -1) => {
      setActiveTool((currentTool) => {
        if (currentTool === null) {
          const nextTool = step === 1 ? toolOrder[0] : toolOrder[toolOrder.length - 1];
          lastToolRef.current = nextTool;
          return nextTool;
        }
        const currentIndex = toolOrder.indexOf(currentTool);
        const nextIndex = (currentIndex + step + toolOrder.length) % toolOrder.length;
        const nextTool = toolOrder[nextIndex];
        lastToolRef.current = nextTool;
        return nextTool;
      });
    },
    [toolOrder],
  );

  const toggleBottomArea = useCallback(() => {
    setIsBottomAreaOpen((current) => !current);
  }, []);
  const closeBottomArea = useCallback(() => {
    setIsBottomAreaOpen(false);
  }, []);
  const openBottomArea = useCallback((tabId: BottomAreaTabId = "sender") => {
    setActiveBottomAreaTabId(tabId);
    setIsBottomAreaOpen(true);
  }, []);
  const toggleRightArea = useCallback(() => {
    setIsRightAreaOpen((current) => !current);
  }, []);

  return {
    activeBottomAreaTabId,
    activeTool,
    closeBottomArea,
    cycleTool,
    findQuery,
    isBottomAreaOpen,
    isRightAreaOpen,
    openBottomArea,
    selectedTargetKey,
    setFindQuery,
    setActiveBottomAreaTabId,
    setSelectedTargetKey,
    setToolOrder,
    toggleToolPanel,
    toggleBottomArea,
    toggleRightArea,
    toggleTool,
    toolOrder,
  };
}
