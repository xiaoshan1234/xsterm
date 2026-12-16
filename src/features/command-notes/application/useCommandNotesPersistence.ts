import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { CommandNotesData } from "../contracts";
import {
  commandNotesRepository,
  type CommandNotesRepository,
} from "../persistence/commandNotesRepository";

interface UseCommandNotesPersistenceOptions {
  data: CommandNotesData;
  setData: Dispatch<SetStateAction<CommandNotesData>>;
  repository?: CommandNotesRepository;
  onSaveError?: (operation: string, cause: unknown) => void;
}

export interface CommandNotesPersistenceStatus {
  isLoaded: boolean;
  error: string | null;
}

export function useCommandNotesPersistence({
  data,
  setData,
  repository = commandNotesRepository,
  onSaveError,
}: UseCommandNotesPersistenceOptions): CommandNotesPersistenceStatus {
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipInitialPersistRef = useRef(true);

  useEffect(() => {
    let isCancelled = false;
    const initialize = async () => {
      try {
        const savedData = await repository.load();
        if (!isCancelled) {
          setData(savedData);
        }
      } catch (cause) {
        if (!isCancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        if (!isCancelled) {
          setIsLoaded(true);
        }
      }
    };

    void initialize();
    return () => {
      isCancelled = true;
    };
  }, [repository, setData]);

  useEffect(() => {
    if (!isLoaded) return;
    if (skipInitialPersistRef.current) {
      skipInitialPersistRef.current = false;
      return;
    }

    void repository.persist(data).catch((cause) => {
      if (onSaveError) {
        onSaveError("save command notes", cause);
      } else {
        console.error("Failed to persist command notes:", cause);
      }
    });
  }, [data, isLoaded, onSaveError, repository]);

  return { isLoaded, error };
}
