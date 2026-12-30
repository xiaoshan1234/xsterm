import type { TerminalKind } from "../../../features/terminal";
import { VT_MODE_MOUSE_REPORTING, VT_MODE_SGR_MOUSE } from "../application/vtDisplayFrame";

const ESC = String.fromCharCode(0x1b);
const TMUX_DEVICE_ATTRIBUTES_REPLY = new RegExp(`${ESC}\\[\\?1;2c`, "g");
const MAX_LEGACY_MOUSE_COORDINATE = 223;

export interface TerminalWheelMouseInput {
  direction: "up" | "down";
  column: number;
  row: number;
  modeBits: number;
  isShiftKey?: boolean;
  isAltKey?: boolean;
  isControlKey?: boolean;
}

/**
 * Some outer terminal emulators answer `CSI c` with `ESC[?1;2c`. tmux already
 * provides the inner terminal attributes, so a late outer DA reply must not be
 * forwarded into a tmux pane where the shell would echo it as visible text.
 */
export function filterTerminalInput(kind: TerminalKind["type"] | undefined, input: string): string {
  if (kind !== "tmux-pane") return input;
  return input.replace(TMUX_DEVICE_ATTRIBUTES_REPLY, "");
}

export function encodeTerminalWheelMouseInput({
  direction,
  column,
  row,
  modeBits,
  isShiftKey = false,
  isAltKey = false,
  isControlKey = false,
}: TerminalWheelMouseInput): string | null {
  if ((modeBits & VT_MODE_MOUSE_REPORTING) === 0) return null;

  const wheelButton = direction === "up" ? 64 : 65;
  const modifierBits = (isShiftKey ? 4 : 0) | (isAltKey ? 8 : 0) | (isControlKey ? 16 : 0);
  const encodedButton = wheelButton | modifierBits;
  const x = Math.max(1, Math.floor(column) + 1);
  const y = Math.max(1, Math.floor(row) + 1);

  if ((modeBits & VT_MODE_SGR_MOUSE) !== 0) {
    return `\x1b[<${encodedButton};${x};${y}M`;
  }

  const legacyButton = encodedButton + 32;
  const legacyX = Math.min(MAX_LEGACY_MOUSE_COORDINATE, x) + 32;
  const legacyY = Math.min(MAX_LEGACY_MOUSE_COORDINATE, y) + 32;
  return `\x1b[M${String.fromCharCode(legacyButton, legacyX, legacyY)}`;
}
