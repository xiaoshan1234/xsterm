const MIN_COLUMNS = 2;
const MIN_ROWS = 1;
const DEFAULT_COLUMNS = 80;
const DEFAULT_ROWS = 24;

export interface TerminalGridSize {
  columns: number;
  rows: number;
}

interface CalculateTerminalGridSizeOptions {
  isWindowActive: boolean;
  sizingMode?: "auto" | "fixed";
  width: number;
  height: number;
  cellWidth: number;
  cellHeight: number;
  fixedColumns?: number;
  fixedRows?: number;
}

export function calculateTerminalGridSize({
  isWindowActive,
  sizingMode,
  width,
  height,
  cellWidth,
  cellHeight,
  fixedColumns,
  fixedRows,
}: CalculateTerminalGridSizeOptions): TerminalGridSize | null {
  if (sizingMode === "fixed") {
    return {
      columns: Math.max(MIN_COLUMNS, fixedColumns ?? DEFAULT_COLUMNS),
      rows: Math.max(MIN_ROWS, fixedRows ?? DEFAULT_ROWS),
    };
  }

  if (!isWindowActive || width <= 0 || height <= 0 || cellWidth <= 0 || cellHeight <= 0) {
    return null;
  }

  return {
    columns: Math.max(MIN_COLUMNS, Math.floor(width / cellWidth)),
    rows: Math.max(MIN_ROWS, Math.floor(height / cellHeight)),
  };
}
