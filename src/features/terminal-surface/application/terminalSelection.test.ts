import { describe, expect, it } from "vitest";
import {
  extractTerminalSelectionText,
  isTerminalCellSelected,
  normalizeTerminalSelection,
} from "./terminalSelection";
import {
  VT_CELL_WIDE_CHAR,
  VT_CELL_WIDE_CHAR_SPACER,
  VT_CELL_WRAPLINE,
  type VtDisplayCell,
  type VtDisplayFrame,
} from "./vtDisplayFrame";

function cell(text: string, flags = 0): VtDisplayCell {
  return { text, foreground: 0, background: 0, flags };
}

function frame(rows: string[][], flags: Array<[number, number, number]> = []): VtDisplayFrame {
  const columns = Math.max(...rows.map((row) => row.length));
  const cells = rows.flatMap((row) =>
    Array.from({ length: columns }, (_, column) => cell(row[column] ?? " ")),
  );
  for (const [row, column, flag] of flags) {
    cells[row * columns + column].flags |= flag;
  }
  return {
    revision: 1,
    columns,
    rows: rows.length,
    cursorColumn: 0,
    cursorRow: 0,
    cursorVisible: false,
    cursorShape: 0,
    modeBits: 0,
    displayOffset: 0,
    historySize: 0,
    cells,
  };
}

describe("terminal selection", () => {
  it("normalizes reverse drags and reports selected cells", () => {
    const displayFrame = frame([
      ["a", "b", "c"],
      ["d", "e", "f"],
    ]);
    const normalized = normalizeTerminalSelection(
      {
        anchor: { row: 1, column: 1 },
        focus: { row: 0, column: 1 },
      },
      displayFrame,
    );

    expect(normalized).toEqual({
      start: { row: 0, column: 1 },
      end: { row: 1, column: 1 },
    });
    expect(isTerminalCellSelected(0, 1, normalized, 3)).toBe(true);
    expect(isTerminalCellSelected(0, 0, normalized, 3)).toBe(false);
  });

  it("extracts multiple rows and ignores wide-character spacers", () => {
    const displayFrame = frame(
      [
        ["你", " ", "a", " "],
        ["b", "c", " ", " "],
      ],
      [
        [0, 0, VT_CELL_WIDE_CHAR],
        [0, 1, VT_CELL_WIDE_CHAR_SPACER],
      ],
    );

    expect(
      extractTerminalSelectionText(displayFrame, {
        anchor: { row: 0, column: 0 },
        focus: { row: 1, column: 1 },
      }),
    ).toBe("你a\nbc");
  });

  it("does not insert a newline for a wrapped row", () => {
    const displayFrame = frame(
      [
        ["a", "b"],
        ["c", "d"],
      ],
      [[0, 1, VT_CELL_WRAPLINE]],
    );

    expect(
      extractTerminalSelectionText(displayFrame, {
        anchor: { row: 0, column: 0 },
        focus: { row: 1, column: 1 },
      }),
    ).toBe("abcd");
  });
});
