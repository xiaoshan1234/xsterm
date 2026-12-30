import {
  VT_CELL_WIDE_CHAR_SPACER,
  VT_MODE_ALT_SCREEN,
  type VtDisplayFrame,
} from "./vtDisplayFrame";

export interface VtGutterRow {
  row: number;
  line: number;
  bookmarked: boolean;
}

export function createVtGutterRows(
  frame: VtDisplayFrame,
  bookmarks: ReadonlySet<number>,
): VtGutterRow[] {
  if (frame.columns <= 0 || frame.rows <= 0 || (frame.modeBits & VT_MODE_ALT_SCREEN) !== 0) {
    return [];
  }

  const lastRow = findLastNumberedRow(frame);
  if (lastRow < 0) return [];

  const absoluteStart = Math.max(0, frame.historySize - frame.displayOffset);
  const rows: VtGutterRow[] = [];
  for (let row = 0; row <= lastRow; row += 1) {
    const line = absoluteStart + row;
    rows.push({ row, line, bookmarked: bookmarks.has(line) });
  }
  return rows;
}

export function getVtRowText(frame: VtDisplayFrame, row: number): string {
  if (row < 0 || row >= frame.rows) return "";
  let text = "";
  for (let column = 0; column < frame.columns; column += 1) {
    const cell = frame.cells[row * frame.columns + column];
    if (!cell || (cell.flags & VT_CELL_WIDE_CHAR_SPACER) !== 0) continue;
    text += cell.text;
  }
  return text.trimEnd();
}

function findLastNumberedRow(frame: VtDisplayFrame): number {
  let lastRow = -1;
  if (
    frame.displayOffset === 0 &&
    frame.cursorVisible &&
    frame.cursorRow >= 0 &&
    frame.cursorRow < frame.rows
  ) {
    lastRow = frame.cursorRow;
  }

  for (let row = frame.rows - 1; row > lastRow; row -= 1) {
    if (rowHasText(frame, row)) {
      lastRow = row;
      break;
    }
  }
  return lastRow;
}

function rowHasText(frame: VtDisplayFrame, row: number): boolean {
  for (let column = 0; column < frame.columns; column += 1) {
    const cell = frame.cells[row * frame.columns + column];
    if (cell && (cell.flags & VT_CELL_WIDE_CHAR_SPACER) === 0 && cell.text.trim().length > 0) {
      return true;
    }
  }
  return false;
}
