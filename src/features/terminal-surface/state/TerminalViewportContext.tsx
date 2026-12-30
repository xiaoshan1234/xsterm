import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { TerminalId } from "../../../models";
import type { TerminalSearchResult } from "../application/terminalSearch";

export interface TerminalViewportController {
  getTopLine: () => number;
  scrollToLine: (line: number) => void;
  scrollToBookmark: (target: { line: number; text: string }) => void;
  search: (
    query: string,
    direction: 1 | -1 | 0,
  ) => TerminalSearchResult | Promise<TerminalSearchResult>;
  selectSearchResult: (index: number) => TerminalSearchResult | Promise<TerminalSearchResult>;
  clearSearch: () => void;
  replaceInput: (currentText: string, command: string) => boolean;
}

interface TerminalViewportContextValue {
  register: (terminalId: TerminalId, controller: TerminalViewportController) => () => void;
  getTopLine: (terminalId: TerminalId) => number | undefined;
  scrollToLine: (terminalId: TerminalId, line: number) => void;
  scrollToBookmark: (terminalId: TerminalId, target: { line: number; text: string }) => void;
  search: (
    terminalId: TerminalId,
    query: string,
    direction: 1 | -1 | 0,
  ) => Promise<TerminalSearchResult | undefined>;
  selectSearchResult: (
    terminalId: TerminalId,
    index: number,
  ) => Promise<TerminalSearchResult | undefined>;
  clearSearch: (terminalId: TerminalId) => void;
  replaceInput: (terminalId: TerminalId, currentText: string, command: string) => boolean;
  reportAlternateScreen: (terminalId: TerminalId, isAlternate: boolean) => void;
  isAlternateScreen: (terminalId: TerminalId) => boolean;
  alternateScreenRevision: number;
}

const TerminalViewportContext = createContext<TerminalViewportContextValue | null>(null);

export function TerminalViewportProvider({ children }: { children: ReactNode }) {
  const controllersRef = useRef(new Map<TerminalId, TerminalViewportController>());
  const alternateScreenIdsRef = useRef(new Set<TerminalId>());
  const [alternateScreenRevision, setAlternateScreenRevision] = useState(0);

  const register = useCallback((terminalId: TerminalId, controller: TerminalViewportController) => {
    controllersRef.current.set(terminalId, controller);
    return () => {
      if (controllersRef.current.get(terminalId) === controller) {
        controllersRef.current.delete(terminalId);
        if (alternateScreenIdsRef.current.delete(terminalId)) {
          setAlternateScreenRevision((revision) => revision + 1);
        }
      }
    };
  }, []);

  const getTopLine = useCallback((terminalId: TerminalId) => {
    return controllersRef.current.get(terminalId)?.getTopLine();
  }, []);

  const scrollToLine = useCallback((terminalId: TerminalId, line: number) => {
    controllersRef.current.get(terminalId)?.scrollToLine(line);
  }, []);

  const scrollToBookmark = useCallback(
    (terminalId: TerminalId, target: { line: number; text: string }) => {
      controllersRef.current.get(terminalId)?.scrollToBookmark(target);
    },
    [],
  );

  const search = useCallback((terminalId: TerminalId, query: string, direction: 1 | -1 | 0) => {
    return Promise.resolve(controllersRef.current.get(terminalId)?.search(query, direction));
  }, []);

  const selectSearchResult = useCallback((terminalId: TerminalId, index: number) => {
    return Promise.resolve(controllersRef.current.get(terminalId)?.selectSearchResult(index));
  }, []);

  const clearSearch = useCallback((terminalId: TerminalId) => {
    controllersRef.current.get(terminalId)?.clearSearch();
  }, []);

  const replaceInput = useCallback(
    (terminalId: TerminalId, currentText: string, command: string) => {
      return controllersRef.current.get(terminalId)?.replaceInput(currentText, command) ?? false;
    },
    [],
  );

  const reportAlternateScreen = useCallback((terminalId: TerminalId, isAlternate: boolean) => {
    const contains = alternateScreenIdsRef.current.has(terminalId);
    if (contains === isAlternate) return;
    if (isAlternate) {
      alternateScreenIdsRef.current.add(terminalId);
    } else {
      alternateScreenIdsRef.current.delete(terminalId);
    }
    setAlternateScreenRevision((revision) => revision + 1);
  }, []);

  const isAlternateScreen = useCallback((terminalId: TerminalId) => {
    return alternateScreenIdsRef.current.has(terminalId);
  }, []);

  const value = useMemo(
    () => ({
      register,
      getTopLine,
      scrollToLine,
      scrollToBookmark,
      search,
      selectSearchResult,
      clearSearch,
      replaceInput,
      reportAlternateScreen,
      isAlternateScreen,
      alternateScreenRevision,
    }),
    [
      alternateScreenRevision,
      clearSearch,
      getTopLine,
      isAlternateScreen,
      register,
      replaceInput,
      reportAlternateScreen,
      scrollToBookmark,
      scrollToLine,
      search,
      selectSearchResult,
    ],
  );

  return (
    <TerminalViewportContext.Provider value={value}>{children}</TerminalViewportContext.Provider>
  );
}

export function useTerminalViewport(): TerminalViewportContextValue {
  const value = useContext(TerminalViewportContext);
  if (!value) {
    throw new Error("TerminalViewportProvider is missing");
  }
  return value;
}
