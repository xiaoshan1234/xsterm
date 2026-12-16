import type { Terminal as XTerm } from "@xterm/xterm";

export interface TerminalSearchMatch {
  line: number;
  column: number;
  length: number;
  preview: string;
}

export interface TerminalSearchResult {
  activeIndex: number;
  total: number;
}

interface SearchableLine {
  text: string;
  startColumns: number[];
  cellWidths: number[];
}

function makeSearchableLine(
  line: ReturnType<XTerm["buffer"]["active"]["getLine"]>,
  cols: number,
): SearchableLine {
  let text = "";
  const startColumns: number[] = [];
  const cellWidths: number[] = [];

  for (let column = 0; column < cols; column++) {
    const cell = line?.getCell(column);
    const width = cell?.getWidth() ?? 1;
    if (width === 0) continue;

    const chars = cell?.getChars() || "";
    if (!chars) {
      text += " ";
      startColumns.push(column);
      cellWidths.push(1);
      continue;
    }

    for (let index = 0; index < chars.length; index++) {
      startColumns.push(column);
      cellWidths.push(index === 0 ? Math.max(width, 1) : 0);
    }
    text += chars;
  }

  const trimmedLength = text.trimEnd().length;
  return {
    text: text.slice(0, trimmedLength),
    startColumns: startColumns.slice(0, trimmedLength),
    cellWidths: cellWidths.slice(0, trimmedLength),
  };
}

export function collectTerminalSearchMatches(
  terminal: XTerm,
  query: string,
): TerminalSearchMatch[] {
  const buffer = terminal.buffer.active;
  if (buffer.type === "alternate" || query.length === 0) return [];

  const needle = query.toLocaleLowerCase();
  const matches: TerminalSearchMatch[] = [];

  for (let lineIndex = 0; lineIndex < buffer.length; lineIndex++) {
    const line = buffer.getLine(lineIndex);
    if (!line) continue;

    const searchable = makeSearchableLine(line, terminal.cols);
    const haystack = searchable.text.toLocaleLowerCase();
    let fromIndex = 0;

    while (fromIndex <= haystack.length - needle.length) {
      const matchIndex = haystack.indexOf(needle, fromIndex);
      if (matchIndex < 0) break;

      const endIndex = matchIndex + needle.length - 1;
      const startColumn = searchable.startColumns[matchIndex] ?? 0;
      const endColumn =
        (searchable.startColumns[endIndex] ?? startColumn) + (searchable.cellWidths[endIndex] ?? 1);

      matches.push({
        line: lineIndex,
        column: startColumn,
        length: Math.max(1, endColumn - startColumn),
        preview: searchable.text.trim(),
      });
      fromIndex = matchIndex + Math.max(needle.length, 1);
    }
  }

  return matches;
}
