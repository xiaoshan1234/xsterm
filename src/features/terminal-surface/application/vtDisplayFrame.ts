const SNAPSHOT_MAGIC = 0x31545658; // "XVT1" little-endian u32
const SNAPSHOT_VERSION = 1;
const SNAPSHOT_HEADER_BYTES = 40;
const SNAPSHOT_CELL_BYTES = 14;

export const VT_MODE_ALT_SCREEN = 1 << 12;
export const VT_MODE_BRACKETED_PASTE = 1 << 4;
export const VT_MODE_APP_CURSOR = 1 << 1;
export const VT_MODE_MOUSE_REPORT_CLICK = 1 << 3;
export const VT_MODE_SGR_MOUSE = 1 << 5;
export const VT_MODE_MOUSE_MOTION = 1 << 6;
export const VT_MODE_MOUSE_DRAG = 1 << 13;
export const VT_MODE_MOUSE_REPORTING =
  VT_MODE_MOUSE_REPORT_CLICK | VT_MODE_MOUSE_MOTION | VT_MODE_MOUSE_DRAG;

export const VT_CELL_INVERSE = 1 << 0;
export const VT_CELL_BOLD = 1 << 1;
export const VT_CELL_ITALIC = 1 << 2;
export const VT_CELL_UNDERLINE = 1 << 3;
export const VT_CELL_WRAPLINE = 1 << 4;
export const VT_CELL_WIDE_CHAR = 1 << 5;
export const VT_CELL_WIDE_CHAR_SPACER = 1 << 6;
export const VT_CELL_DIM = 1 << 7;
export const VT_CELL_HIDDEN = 1 << 8;
export const VT_CELL_STRIKEOUT = 1 << 9;

export interface VtDisplayCell {
  text: string;
  foreground: number;
  background: number;
  flags: number;
}

export interface VtDisplayFrame {
  revision: number;
  columns: number;
  rows: number;
  cursorColumn: number;
  cursorRow: number;
  cursorVisible: boolean;
  cursorShape: number;
  modeBits: number;
  displayOffset: number;
  historySize: number;
  cells: readonly VtDisplayCell[];
}

export function decodeVtDisplayFrame(buffer: ArrayBuffer): VtDisplayFrame {
  const view = new DataView(buffer);
  if (view.byteLength < SNAPSHOT_HEADER_BYTES) {
    throw new Error("VT display frame is shorter than its header");
  }
  if (view.getUint32(0, true) !== SNAPSHOT_MAGIC) {
    throw new Error("VT display frame has an invalid magic value");
  }
  const version = view.getUint16(4, true);
  if (version !== SNAPSHOT_VERSION) {
    throw new Error(`Unsupported VT display frame version: ${version}`);
  }

  const columns = view.getUint16(6, true);
  const rows = view.getUint16(8, true);
  const cellCount = columns * rows;
  const expectedBytes = SNAPSHOT_HEADER_BYTES + cellCount * SNAPSHOT_CELL_BYTES;
  if (buffer.byteLength !== expectedBytes) {
    throw new Error(
      `VT display frame size mismatch: expected ${expectedBytes}, received ${buffer.byteLength}`,
    );
  }

  const cells = new Array<VtDisplayCell>(cellCount);
  let offset = SNAPSHOT_HEADER_BYTES;
  for (let index = 0; index < cellCount; index += 1) {
    const codePoint = view.getUint32(offset, true);
    const foreground = view.getUint32(offset + 4, true);
    const background = view.getUint32(offset + 8, true);
    const flags = view.getUint16(offset + 12, true);
    cells[index] = {
      text: codePoint === 0 ? " " : String.fromCodePoint(codePoint),
      foreground,
      background,
      flags,
    };
    offset += SNAPSHOT_CELL_BYTES;
  }

  return {
    revision: Number(view.getBigUint64(28, true)),
    columns,
    rows,
    cursorColumn: view.getUint16(10, true),
    cursorRow: view.getUint16(12, true),
    cursorVisible: view.getUint8(26) !== 0,
    cursorShape: view.getUint8(27),
    modeBits: view.getUint32(14, true),
    displayOffset: view.getUint32(18, true),
    historySize: view.getUint32(22, true),
    cells,
  };
}
