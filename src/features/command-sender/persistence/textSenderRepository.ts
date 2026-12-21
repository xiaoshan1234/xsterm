import type { TextSenderState } from "./textSenderStorage";
import { loadTextSenderState, persistTextSenderState } from "./textSenderStorage";

export interface TextSenderRepository {
  load: () => Promise<TextSenderState>;
  persist: (state: TextSenderState) => Promise<void>;
}

export const textSenderRepository: TextSenderRepository = {
  load: loadTextSenderState,
  persist: persistTextSenderState,
};
