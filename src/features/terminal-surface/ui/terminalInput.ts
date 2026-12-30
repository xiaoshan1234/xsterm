import type { TerminalKind } from "../../../features/terminal";

const ESC = String.fromCharCode(0x1b);
const TMUX_DEVICE_ATTRIBUTES_REPLY = new RegExp(`${ESC}\\[\\?1;2c`, "g");

/**
 * Some outer terminal emulators answer `CSI c` with `ESC[?1;2c`. tmux already
 * provides the inner terminal attributes, so a late outer DA reply must not be
 * forwarded into a tmux pane where the shell would echo it as visible text.
 */
export function filterTerminalInput(kind: TerminalKind["type"] | undefined, input: string): string {
  if (kind !== "tmux-pane") return input;
  return input.replace(TMUX_DEVICE_ATTRIBUTES_REPLY, "");
}
