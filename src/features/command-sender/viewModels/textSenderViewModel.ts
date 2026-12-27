export type TextSenderMode = "line" | "character";

export interface TextSenderTab {
  id: string;
  title: string;
  text: string;
}

export const DEFAULT_TEXT_SENDER_TAB_ID = "sender-default";
export const DEFAULT_TEXT_SENDER_TAB_TITLE = "default";

export const MIN_SENDER_RATE = 1;
export const MAX_SENDER_RATE = 1000;

export const DEFAULT_SENDER_RATES: Record<TextSenderMode, number> = {
  line: 5,
  character: 50,
};

export function createTextSenderTab(tabNumber: number): TextSenderTab {
  return {
    id: `sender-tab-${tabNumber}`,
    title: `Tab ${tabNumber}`,
    text: "",
  };
}

export function createDefaultTextSenderTab(): TextSenderTab {
  return {
    id: DEFAULT_TEXT_SENDER_TAB_ID,
    title: DEFAULT_TEXT_SENDER_TAB_TITLE,
    text: "",
  };
}

export function ensureDefaultTextSenderTab(
  existingTabs: readonly TextSenderTab[],
): TextSenderTab[] {
  const existingDefault = existingTabs.find((tab) => tab.id === DEFAULT_TEXT_SENDER_TAB_ID);
  const defaultTab: TextSenderTab = {
    ...(existingDefault ?? createDefaultTextSenderTab()),
    title: DEFAULT_TEXT_SENDER_TAB_TITLE,
  };
  return [defaultTab, ...existingTabs.filter((tab) => tab.id !== DEFAULT_TEXT_SENDER_TAB_ID)];
}

export function upsertDefaultTextSenderTab(
  existingTabs: readonly TextSenderTab[],
  command: string,
): TextSenderTab[] {
  const existingDefault = existingTabs.find((tab) => tab.id === DEFAULT_TEXT_SENDER_TAB_ID);
  const defaultTab: TextSenderTab = {
    ...(existingDefault ?? createDefaultTextSenderTab()),
    title: DEFAULT_TEXT_SENDER_TAB_TITLE,
    text: command,
  };
  return [defaultTab, ...existingTabs.filter((tab) => tab.id !== DEFAULT_TEXT_SENDER_TAB_ID)];
}

export function getNextTextSenderTabNumber(tabs: readonly TextSenderTab[]): number {
  let highestTabNumber = 0;
  for (const tab of tabs) {
    const match = /^sender-tab-(\d+)$/.exec(tab.id);
    if (!match) continue;
    highestTabNumber = Math.max(highestTabNumber, Number(match[1]));
  }
  return highestTabNumber + 1;
}

export function splitTextForSender(text: string, mode: TextSenderMode): string[] {
  if (text.length === 0) return [];

  const normalizedText = text.replace(/\r\n?/g, "\n");

  if (mode === "character") {
    return Array.from(normalizedText, (character) => (character === "\n" ? "\r" : character));
  }

  const inputLines = normalizedText.split("\n");
  if (inputLines[inputLines.length - 1] === "") {
    inputLines.pop();
  }
  return inputLines.map((line) => `${line}\r`);
}

export function normalizeSenderRate(rate: number): number {
  if (!Number.isFinite(rate)) return MIN_SENDER_RATE;
  return Math.min(MAX_SENDER_RATE, Math.max(MIN_SENDER_RATE, rate));
}

export function getSenderIntervalMs(rate: number): number {
  return Math.round(1000 / normalizeSenderRate(rate));
}

export function getSenderUnitLabel(mode: TextSenderMode, count: number): string {
  const label = mode === "line" ? "line" : "character";
  return count === 1 ? label : `${label}s`;
}
