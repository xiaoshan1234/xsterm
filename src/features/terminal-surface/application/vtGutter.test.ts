import { describe, expect, it } from "vitest";
import {
  VT_CELL_WIDE_CHAR,
  VT_CELL_WIDE_CHAR_SPACER,
  VT_MODE_ALT_SCREEN,
  type VtDisplayCell,
  type VtDisplayFrame,
} from "./vtDisplayFrame";
import { createVtGutterRows, getVtRowText } from "./vtGutter";

function cell(text: string, flags = 0): VtDisplayCell {
  return { text, foreground: 0, background: 0, flags };
}

function frame(
  rows: readonly (readonly string[])[],
  overrides: Partial<VtDisplayFrame> = {},
): VtDisplayFrame {
  const columns = Math.max(...rows.map((row) => row.length), 0);
  const cells = rows.flatMap((row) =>
    Array.from({ length: columns }, (_, column) => cell(row[column] ?? " ")),
  );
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
    ...overrides,
  };
}

describe("vt gutter", () => {
  it("numbers the visible viewport using absolute scrollback lines", () => {
    const rows = createVtGutterRows(
      frame(
        [
          [" ", " ", " ", " "],
          ["a", "b", "c", " "],
          [" ", " ", " ", " "],
        ],
        { historySize: 10, displayOffset: 2, cursorVisible: false },
      ),
      new Set([9]),
    );

    expect(rows).toEqual([
      { row: 0, line: 8, bookmarked: false },
      { row: 1, line: 9, bookmarked: true },
    ]);
  });

  it("keeps numbering through a visible empty cursor row", () => {
    const rows = createVtGutterRows(
      frame(
        [
          [" ", " ", " "],
          [" ", " ", " "],
        ],
        {
          cursorRow: 1,
          cursorVisible: true,
        },
      ),
      new Set(),
    );

    expect(rows.map((row) => row.line)).toEqual([0, 1]);
  });

  it("hides on the alternate screen", () => {
    expect(
      createVtGutterRows(
        frame([["x"]], { modeBits: VT_MODE_ALT_SCREEN, cursorVisible: true }),
        new Set(),
      ),
    ).toEqual([]);
  });

  it("extracts row text without wide-character spacers", () => {
    const displayFrame = {
      ...frame([["a", " ", "b"]]),
      cells: [cell("a", VT_CELL_WIDE_CHAR), cell(" ", VT_CELL_WIDE_CHAR_SPACER), cell("b")],
    };

    expect(getVtRowText(displayFrame, 0)).toBe("ab");
  });
});
