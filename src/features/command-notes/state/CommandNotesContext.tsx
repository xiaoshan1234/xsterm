import { createContext, useContext, type ReactNode } from "react";
import type { CommandNotesContextValue } from "../contracts";

const CommandNotesContext = createContext<CommandNotesContextValue | null>(null);

export function CommandNotesProvider({
  children,
  value,
}: {
  children: ReactNode;
  value: CommandNotesContextValue;
}) {
  return <CommandNotesContext.Provider value={value}>{children}</CommandNotesContext.Provider>;
}

export function useCommandNotes(): CommandNotesContextValue {
  const value = useContext(CommandNotesContext);
  if (value === null) {
    throw new Error("useCommandNotes must be used within CommandNotesProvider");
  }
  return value;
}
