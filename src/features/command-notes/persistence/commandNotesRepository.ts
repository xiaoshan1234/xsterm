import type { CommandNotesData } from "../contracts";
import { loadCommandNotesStrict, persistCommandNotesStrict } from "./commandNotesStorage";

export interface CommandNotesRepository {
  load: () => Promise<CommandNotesData>;
  persist: (data: CommandNotesData) => Promise<void>;
}

export const commandNotesRepository: CommandNotesRepository = {
  load: loadCommandNotesStrict,
  persist: persistCommandNotesStrict,
};
