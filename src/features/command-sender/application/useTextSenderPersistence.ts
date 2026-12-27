import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  DEFAULT_TEXT_SENDER_TAB_ID,
  ensureDefaultTextSenderTab,
  type TextSenderTab,
} from "../viewModels/textSenderViewModel";
import {
  textSenderRepository,
  type TextSenderRepository,
} from "../persistence/textSenderRepository";
import {
  TEXT_SENDER_STATE_SCHEMA_VERSION,
  type TextSenderState,
} from "../persistence/textSenderStorage";

const SAVE_DELAY_MS = 250;

interface UseTextSenderPersistenceOptions {
  enabled: boolean;
  tabs: TextSenderTab[];
  activeTabId: string;
  setTabs: Dispatch<SetStateAction<TextSenderTab[]>>;
  setActiveTabId: Dispatch<SetStateAction<string>>;
  repository?: TextSenderRepository;
  onPersistenceError?: (operation: string, cause: unknown) => void;
}

export interface TextSenderPersistenceStatus {
  isLoaded: boolean;
  error: string | null;
}

export function useTextSenderPersistence({
  enabled,
  tabs,
  activeTabId,
  setTabs,
  setActiveTabId,
  repository = textSenderRepository,
  onPersistenceError,
}: UseTextSenderPersistenceOptions): TextSenderPersistenceStatus {
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHydratedRef = useRef(false);
  const hasDirtyStateRef = useRef(false);
  const skipInitialPersistRef = useRef(true);
  const latestStateRef = useRef<TextSenderState | null>(null);
  const onPersistenceErrorRef = useRef(onPersistenceError);

  useEffect(() => {
    onPersistenceErrorRef.current = onPersistenceError;
  }, [onPersistenceError]);

  useEffect(() => {
    if (!enabled) {
      setIsLoaded(true);
      return;
    }

    let isCancelled = false;
    const load = async () => {
      try {
        const savedState = await repository.load();
        if (isCancelled) return;
        const tabs = ensureDefaultTextSenderTab(savedState.tabs);
        const activeTabId =
          tabs.find((tab) => tab.id === savedState.activeTabId)?.id ?? DEFAULT_TEXT_SENDER_TAB_ID;
        const hydratedState: TextSenderState = {
          ...savedState,
          tabs,
          activeTabId,
        };
        latestStateRef.current = hydratedState;
        isHydratedRef.current = true;
        setTabs(hydratedState.tabs);
        setActiveTabId(hydratedState.activeTabId);
      } catch (cause) {
        if (!isCancelled) {
          const message = cause instanceof Error ? cause.message : String(cause);
          setError(message);
          reportPersistenceError(onPersistenceErrorRef.current, "load Sender state", cause);
        }
      } finally {
        if (!isCancelled) setIsLoaded(true);
      }
    };

    void load();
    return () => {
      isCancelled = true;
    };
  }, [enabled, repository, setActiveTabId, setTabs]);

  useEffect(() => {
    if (!enabled || !isLoaded || !isHydratedRef.current) return;

    latestStateRef.current = {
      version: TEXT_SENDER_STATE_SCHEMA_VERSION,
      tabs,
      activeTabId,
    };
    if (skipInitialPersistRef.current) {
      skipInitialPersistRef.current = false;
      return;
    }

    hasDirtyStateRef.current = true;
    const timeoutId = window.setTimeout(() => {
      const state = latestStateRef.current;
      if (!state) return;
      hasDirtyStateRef.current = false;
      void repository.persist(state).catch((cause) => {
        hasDirtyStateRef.current = true;
        reportPersistenceError(onPersistenceErrorRef.current, "save Sender state", cause);
      });
    }, SAVE_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [activeTabId, enabled, isLoaded, repository, tabs]);

  useEffect(() => {
    return () => {
      if (!enabled || !isHydratedRef.current || !hasDirtyStateRef.current) return;
      const state = latestStateRef.current;
      if (state) {
        void repository
          .persist(state)
          .catch((cause) =>
            reportPersistenceError(onPersistenceErrorRef.current, "save Sender state", cause),
          );
      }
    };
  }, [enabled, repository]);

  return { isLoaded, error };
}

function reportPersistenceError(
  onPersistenceError: ((operation: string, cause: unknown) => void) | undefined,
  operation: string,
  cause: unknown,
): void {
  if (onPersistenceError) {
    onPersistenceError(operation, cause);
    return;
  }
  console.error(`Failed to ${operation}:`, cause);
}
