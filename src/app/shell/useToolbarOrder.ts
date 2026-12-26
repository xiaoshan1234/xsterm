import { useCallback, useEffect, useState } from "react";
import { getJsonStore } from "../../infra";
import { TOOL_ORDER, type ToolId } from "./types";

const UI_SHELL_STORE_FILE = "ui-shell.json";
const TOOLBAR_ORDER_KEY = "toolbarOrder";
const SAVE_DELAY_MS = 150;
const TOOL_IDS = new Set<ToolId>(TOOL_ORDER);

export function normalizeToolbarOrder(value: unknown): ToolId[] {
  const normalized: ToolId[] = [];
  if (Array.isArray(value)) {
    for (const candidate of value) {
      if (
        typeof candidate === "string" &&
        TOOL_IDS.has(candidate as ToolId) &&
        !normalized.includes(candidate as ToolId)
      ) {
        normalized.push(candidate as ToolId);
      }
    }
  }

  for (const toolId of TOOL_ORDER) {
    if (!normalized.includes(toolId)) {
      normalized.push(toolId);
    }
  }
  return normalized;
}

export function useToolbarOrder() {
  const [toolOrder, setToolOrderState] = useState<ToolId[]>(() => [...TOOL_ORDER]);
  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    getJsonStore(UI_SHELL_STORE_FILE)
      .get<unknown>(TOOLBAR_ORDER_KEY)
      .then((savedOrder) => {
        if (!cancelled && savedOrder !== undefined) {
          setToolOrderState(normalizeToolbarOrder(savedOrder));
        }
      })
      .catch(() => {
        // Static UI preview and tests have no Tauri store; ordering still works for the session.
      })
      .finally(() => {
        if (!cancelled) setHasLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasLoaded) return;

    const timeoutId = window.setTimeout(() => {
      getJsonStore(UI_SHELL_STORE_FILE)
        .set(TOOLBAR_ORDER_KEY, toolOrder)
        .catch(() => {
          // Persistence is best-effort; reordering must remain responsive.
        });
    }, SAVE_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [hasLoaded, toolOrder]);

  const setToolOrder = useCallback((order: readonly ToolId[]) => {
    setToolOrderState(normalizeToolbarOrder(order));
  }, []);

  return { setToolOrder, toolOrder };
}
