import { useCallback, useEffect, useRef, useState } from "react";
import { getJsonStore } from "../../../infra";

const FILE_BROWSER_STORE_FILE = "file-browser.json";
const FOLDER_BOOKMARKS_KEY = "folderBookmarks";
const SAVE_DELAY_MS = 150;

type FolderBookmarkMap = Record<string, string[]>;

export function normalizeFolderBookmarks(value: unknown): FolderBookmarkMap {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};

  const normalized: FolderBookmarkMap = {};
  for (const [scopeId, paths] of Object.entries(value)) {
    if (!scopeId || !Array.isArray(paths)) continue;
    const uniquePaths: string[] = [];
    for (const candidate of paths) {
      if (typeof candidate !== "string") continue;
      const path = candidate.trim();
      if (path && !uniquePaths.includes(path)) {
        uniquePaths.push(path);
      }
    }
    if (uniquePaths.length > 0) {
      normalized[scopeId] = uniquePaths;
    }
  }
  return normalized;
}

export function useFileBrowserBookmarks(scopeId?: string) {
  const [bookmarkMap, setBookmarkMap] = useState<FolderBookmarkMap>({});
  const [hasLoaded, setHasLoaded] = useState(false);
  const didMutateRef = useRef(false);
  const bookmarks = scopeId ? (bookmarkMap[scopeId] ?? []) : [];

  useEffect(() => {
    let cancelled = false;

    getJsonStore(FILE_BROWSER_STORE_FILE)
      .get<unknown>(FOLDER_BOOKMARKS_KEY)
      .then((savedBookmarks) => {
        if (!cancelled && !didMutateRef.current) {
          setBookmarkMap(normalizeFolderBookmarks(savedBookmarks));
        }
      })
      .catch(() => {
        // Static preview and tests have no Tauri store; bookmarks still work for the session.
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
      getJsonStore(FILE_BROWSER_STORE_FILE)
        .set(FOLDER_BOOKMARKS_KEY, bookmarkMap)
        .catch(() => {
          // Persistence is best-effort; bookmark actions must remain responsive.
        });
    }, SAVE_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [bookmarkMap, hasLoaded]);

  const addBookmark = useCallback(
    (path: string) => {
      const normalizedPath = path.trim();
      if (!scopeId || !normalizedPath) return;
      didMutateRef.current = true;
      setBookmarkMap((current) => {
        const scopedBookmarks = current[scopeId] ?? [];
        if (scopedBookmarks.includes(normalizedPath)) return current;
        return {
          ...current,
          [scopeId]: [...scopedBookmarks, normalizedPath],
        };
      });
    },
    [scopeId],
  );

  const removeBookmark = useCallback(
    (path: string) => {
      if (!scopeId) return;
      didMutateRef.current = true;
      setBookmarkMap((current) => {
        const scopedBookmarks = current[scopeId] ?? [];
        const nextBookmarks = scopedBookmarks.filter((candidate) => candidate !== path);
        if (nextBookmarks.length === scopedBookmarks.length) return current;
        const nextMap = { ...current };
        if (nextBookmarks.length === 0) {
          delete nextMap[scopeId];
        } else {
          nextMap[scopeId] = nextBookmarks;
        }
        return nextMap;
      });
    },
    [scopeId],
  );

  return { addBookmark, bookmarks, removeBookmark };
}
