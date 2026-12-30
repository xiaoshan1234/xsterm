import { describe, expect, it } from "vitest";
import { calculateTerminalGridSize } from "./terminalGridSizing";

const baseOptions = {
  isWindowActive: true,
  sizingMode: "auto" as const,
  width: 800,
  height: 480,
  cellWidth: 10,
  cellHeight: 20,
  fixedColumns: 100,
  fixedRows: 30,
};

describe("terminal grid sizing", () => {
  it("does not resize a terminal while its window tab is hidden", () => {
    expect(
      calculateTerminalGridSize({
        ...baseOptions,
        isWindowActive: false,
        width: 0,
        height: 0,
      }),
    ).toBeNull();
  });

  it("does not turn a transient zero-sized viewport into a 2x1 terminal", () => {
    expect(
      calculateTerminalGridSize({
        ...baseOptions,
        width: 0,
        height: 0,
      }),
    ).toBeNull();
  });

  it("calculates the visible auto-sized grid", () => {
    expect(calculateTerminalGridSize(baseOptions)).toEqual({
      columns: 80,
      rows: 24,
    });
  });

  it("keeps configured dimensions in fixed sizing mode", () => {
    expect(
      calculateTerminalGridSize({
        ...baseOptions,
        isWindowActive: false,
        width: 0,
        height: 0,
        sizingMode: "fixed",
      }),
    ).toEqual({
      columns: 100,
      rows: 30,
    });
  });
});
