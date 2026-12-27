import { getJsonStore } from "../../../infra/storage";
import {
  DEFAULT_TEXT_SENDER_TAB_ID,
  createDefaultTextSenderTab,
  ensureDefaultTextSenderTab,
  type TextSenderTab,
} from "../viewModels/textSenderViewModel";

export const TEXT_SENDER_STATE_SCHEMA_VERSION = 1 as const;

export interface TextSenderState {
  version: typeof TEXT_SENDER_STATE_SCHEMA_VERSION;
  tabs: TextSenderTab[];
  activeTabId: string;
}

const textSenderStore = getJsonStore("ui-shell.json");
const TEXT_SENDER_STATE_KEY = "textSenderState";

export function createDefaultTextSenderState(): TextSenderState {
  const tab = createDefaultTextSenderTab();
  return {
    version: TEXT_SENDER_STATE_SCHEMA_VERSION,
    tabs: [tab],
    activeTabId: tab.id,
  };
}

export async function loadTextSenderState(): Promise<TextSenderState> {
  const raw = await textSenderStore.get<unknown>(TEXT_SENDER_STATE_KEY);
  return parseTextSenderState(raw);
}

export async function persistTextSenderState(state: TextSenderState): Promise<void> {
  await textSenderStore.set<TextSenderState>(TEXT_SENDER_STATE_KEY, {
    version: TEXT_SENDER_STATE_SCHEMA_VERSION,
    tabs: state.tabs.map((tab) => ({ ...tab })),
    activeTabId: state.activeTabId,
  });
}

export function parseTextSenderState(raw: unknown): TextSenderState {
  if (raw === undefined || raw === null) {
    return createDefaultTextSenderState();
  }
  if (!isRecord(raw) || raw.version !== TEXT_SENDER_STATE_SCHEMA_VERSION) {
    throw new Error("Unsupported sender persistence data");
  }
  if (!Array.isArray(raw.tabs)) {
    throw new Error("Invalid sender persistence data");
  }

  const tabs: TextSenderTab[] = [];
  const tabIds = new Set<string>();
  for (const rawTab of raw.tabs) {
    if (!isRecord(rawTab) || typeof rawTab.id !== "string") continue;

    const id = rawTab.id.trim();
    if (!id || tabIds.has(id)) continue;

    const rawTitle = typeof rawTab.title === "string" ? rawTab.title.trim() : "";
    const title = rawTitle || `Tab ${tabs.length + 1}`;
    const text = typeof rawTab.text === "string" ? rawTab.text : "";
    tabIds.add(id);
    tabs.push({ id, title, text });
  }

  const rawActiveTabId = typeof raw.activeTabId === "string" ? raw.activeTabId.trim() : "";
  return {
    version: TEXT_SENDER_STATE_SCHEMA_VERSION,
    tabs: ensureDefaultTextSenderTab(tabs),
    activeTabId: tabIds.has(rawActiveTabId) ? rawActiveTabId : DEFAULT_TEXT_SENDER_TAB_ID,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
