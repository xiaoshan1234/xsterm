import { useCallback, useEffect, useRef, useState } from "react";
import { getJsonStore } from "../../infra";
import { useDragResize } from "../../shared/hooks/useDragResize";

export const DEFAULT_RIGHT_SIDEBAR_WIDTH = 280;
export const MIN_RIGHT_SIDEBAR_WIDTH = 220;
export const MAX_RIGHT_SIDEBAR_WIDTH = 460;

const SHELL_STORE_FILE = "ui-shell.json";
const RIGHT_SIDEBAR_WIDTH_KEY = "rightSidebarWidth";
const SAVE_DELAY_MS = 150;

export function clampRightSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_RIGHT_SIDEBAR_WIDTH;
  return Math.min(MAX_RIGHT_SIDEBAR_WIDTH, Math.max(MIN_RIGHT_SIDEBAR_WIDTH, Math.round(width)));
}

export function useRightSidebarWidth() {
  const [width, setWidth] = useState(DEFAULT_RIGHT_SIDEBAR_WIDTH);
  const [hasLoaded, setHasLoaded] = useState(false);
  const widthRef = useRef(width);
  widthRef.current = width;

  useEffect(() => {
    let cancelled = false;

    getJsonStore(SHELL_STORE_FILE)
      .get<number>(RIGHT_SIDEBAR_WIDTH_KEY)
      .then((savedWidth) => {
        if (!cancelled && savedWidth !== undefined) {
          setWidth(clampRightSidebarWidth(savedWidth));
        }
      })
      .catch(() => {
        // Static UI preview has no Tauri store; resizing still works for the session.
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
      getJsonStore(SHELL_STORE_FILE)
        .set(RIGHT_SIDEBAR_WIDTH_KEY, width)
        .catch(() => {
          // Persistence is best-effort; dragging must remain responsive.
        });
    }, SAVE_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [hasLoaded, width]);

  const { start } = useDragResize({
    direction: "horizontal",
    onDelta: ({ initialValue, delta }) => {
      // The right sidebar resizer is on its leading edge, so leftward drags grow it.
      setWidth(clampRightSidebarWidth(initialValue - delta));
    },
  });

  const startResize = useCallback(
    (event: React.MouseEvent) => {
      start(widthRef.current, event);
    },
    [start],
  );

  const nudgeWidth = useCallback((delta: number) => {
    setWidth((currentWidth) => clampRightSidebarWidth(currentWidth + delta));
  }, []);

  return { width, startResize, nudgeWidth };
}
