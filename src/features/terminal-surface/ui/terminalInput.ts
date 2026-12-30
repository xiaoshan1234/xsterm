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

export type TerminalMouseButton = "left" | "middle" | "right";

export interface TerminalMouseInput {
  action: "press" | "release" | "motion";
  button?: TerminalMouseButton;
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

  return encodeMouseReport(modeBits, encodedButton, false, x, y);
}

export function encodeTerminalMouseInput({
  action,
  button,
  column,
  row,
  modeBits,
  isShiftKey = false,
  isAltKey = false,
  isControlKey = false,
}: TerminalMouseInput): string | null {
  if ((modeBits & VT_MODE_MOUSE_REPORTING) === 0) return null;
  const modifierBits = (isShiftKey ? 4 : 0) | (isAltKey ? 8 : 0) | (isControlKey ? 16 : 0);
  const x = Math.max(1, Math.floor(column) + 1);
  const y = Math.max(1, Math.floor(row) + 1);
  if (action === "motion" && button === undefined) {
    return encodeMouseReport(modeBits, 35 | modifierBits, false, x, y);
  }

  const buttonCode =
    button === "left" ? 0 : button === "middle" ? 1 : button === "right" ? 2 : null;
  if (buttonCode === null) return null;

  const buttonBits = action === "motion" ? 32 : 0;
  return encodeMouseReport(
    modeBits,
    buttonCode | modifierBits | buttonBits,
    action === "release",
    x,
    y,
  );
}

function encodeMouseReport(
  modeBits: number,
  encodedButton: number,
  useSgrReleaseSuffix: boolean,
  x: number,
  y: number,
): string {
  if ((modeBits & VT_MODE_SGR_MOUSE) !== 0) {
    return `\x1b[<${encodedButton};${x};${y}${useSgrReleaseSuffix ? "m" : "M"}`;
  }

  const legacyEncodedButton = useSgrReleaseSuffix ? (encodedButton & 28) | 3 : encodedButton;
  const legacyButton = legacyEncodedButton + 32;
  const legacyX = Math.min(MAX_LEGACY_MOUSE_COORDINATE, Math.max(1, Math.floor(x))) + 32;
  const legacyY = Math.min(MAX_LEGACY_MOUSE_COORDINATE, Math.max(1, Math.floor(y))) + 32;
  return `\x1b[M${String.fromCharCode(legacyButton, legacyX, legacyY)}`;
}
