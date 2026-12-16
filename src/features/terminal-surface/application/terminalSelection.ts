import { VT_CELL_WIDE_CHAR_SPACER, VT_CELL_WRAPLINE, type VtDisplayFrame } from "./vtDisplayFrame";

export interface TerminalSelectionPoint {
  row: number;
  column: number;
}

export interface TerminalSelection {
  anchor: TerminalSelectionPoint;
  focus: TerminalSelectionPoint;
}

export interface NormalizedTerminalSelection {
  start: TerminalSelectionPoint;
  end: TerminalSelectionPoint;
}

export function normalizeTerminalSelection(
  selection: TerminalSelection,
  frame: Pick<VtDisplayFrame, "columns" | "rows">,
): NormalizedTerminalSelection | null {
  if (frame.columns <= 0 || frame.rows <= 0) return null;

  const anchorIndex =
    clamp(selection.anchor.row, 0, frame.rows - 1) * frame.columns +
    clamp(selection.anchor.column, 0, frame.columns - 1);
  const focusIndex =
    clamp(selection.focus.row, 0, frame.rows - 1) * frame.columns +
    clamp(selection.focus.column, 0, frame.columns - 1);
  const [startIndex, endIndex] =
    anchorIndex <= focusIndex ? [anchorIndex, focusIndex] : [focusIndex, anchorIndex];

  return {
    start: {
      row: Math.floor(startIndex / frame.columns),
      column: startIndex % frame.columns,
    },
    end: {
      row: Math.floor(endIndex / frame.columns),
      column: endIndex % frame.columns,
    },
  };
}

export function isTerminalCellSelected(
  row: number,
  column: number,
  selection: NormalizedTerminalSelection | null,
  columns: number,
): boolean {
  if (!selection) return false;
  const cellIndex = row * columns + column;
  const startIndex = selection.start.row * columns + selection.start.column;
  const endIndex = selection.end.row * columns + selection.end.column;
  return cellIndex >= startIndex && cellIndex <= endIndex;
}

export function extractTerminalSelectionText(
  frame: Pick<VtDisplayFrame, "columns" | "rows" | "cells">,
  selection: TerminalSelection,
): string {
  const normalized = normalizeTerminalSelection(selection, frame);
  if (!normalized) return "";

  let text = "";
  for (let row = normalized.start.row; row <= normalized.end.row; row += 1) {
    const firstColumn = row === normalized.start.row ? normalized.start.column : 0;
    const lastColumn = row === normalized.end.row ? normalized.end.column : frame.columns - 1;
    let line = "";
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const cell = frame.cells[row * frame.columns + column];
      if (!cell || (cell.flags & VT_CELL_WIDE_CHAR_SPACER) !== 0) continue;
      line += cell.text;
    }
    const wrapsToNextRow =
      ((frame.cells[row * frame.columns + frame.columns - 1]?.flags ?? 0) & VT_CELL_WRAPLINE) !== 0;
    const continuesOnNextRow = wrapsToNextRow && row < normalized.end.row;
    text += continuesOnNextRow ? line : line.trimEnd();
    if (row < normalized.end.row && !continuesOnNextRow) {
      text += "\n";
    }
  }
  return text;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
