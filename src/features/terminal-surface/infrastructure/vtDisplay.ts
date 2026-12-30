import { Channel, invoke } from "@tauri-apps/api/core";
import type { TerminalId } from "../../../models";

type InvokeFunction = <Value>(command: string, args?: Record<string, unknown>) => Promise<Value>;

const defaultInvoke: InvokeFunction = (command, args) => invoke(command, args);

export async function subscribeVtDisplay(
  terminalId: TerminalId,
  onFrame: (buffer: ArrayBuffer) => void,
  invokeFunction: InvokeFunction = defaultInvoke,
  channelFactory: () => Channel<ArrayBuffer> = () => new Channel<ArrayBuffer>(),
): Promise<() => void> {
  const channel = channelFactory();
  channel.onmessage = (message) => {
    onFrame(message instanceof ArrayBuffer ? message : new Uint8Array(message).buffer);
  };

  const subscriptionId = await invokeFunction<number>("subscribe_vt_display", {
    terminalId,
    channel,
  });

  return () => {
    invokeFunction<void>("unsubscribe_vt_display", {
      terminalId,
      subscriptionId,
    }).catch(() => {
      // The backend removes subscriptions when the webview closes.
    });
  };
}

export async function scrollVtDisplay(
  terminalId: TerminalId,
  delta: number,
  invokeFunction: InvokeFunction = defaultInvoke,
): Promise<void> {
  await invokeFunction<void>("scroll_vt_display", { terminalId, delta });
}

export async function refreshVtDisplay(
  terminalId: TerminalId,
  invokeFunction: InvokeFunction = defaultInvoke,
): Promise<void> {
  await invokeFunction<void>("refresh_vt_display", { terminalId });
}

export async function getVtDisplayText(
  terminalId: TerminalId,
  invokeFunction: InvokeFunction = defaultInvoke,
): Promise<string> {
  return invokeFunction<string>("get_vt_display_text", { terminalId });
}

export async function getVtDisplayLines(
  terminalId: TerminalId,
  invokeFunction: InvokeFunction = defaultInvoke,
): Promise<string[]> {
  return invokeFunction<string[]>("get_vt_display_lines", { terminalId });
}

export const vtDisplayActions = {
  subscribeDisplay: subscribeVtDisplay,
  scroll: scrollVtDisplay,
  refresh: refreshVtDisplay,
  getText: getVtDisplayText,
  getLines: getVtDisplayLines,
};
