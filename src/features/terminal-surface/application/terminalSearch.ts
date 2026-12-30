const SEARCH_CONTEXT_RADIUS = 1;

export interface TerminalSearchContextLine {
  line: number;
  text: string;
}

export interface TerminalSearchMatch {
  line: number;
  column: number;
  length: number;
  preview: string;
  textIndex: number;
  context: TerminalSearchContextLine[];
}

export interface TerminalSearchResult {
  activeIndex: number;
  total: number;
  matches: TerminalSearchMatch[];
}

export function collectVtLineSearchMatches(
  lines: readonly string[],
  query: string,
): TerminalSearchMatch[] {
  const needle = query.toLocaleLowerCase();
  if (!needle) return [];

  const matches: TerminalSearchMatch[] = [];
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? "";
    const haystack = line.toLocaleLowerCase();
    const leadingWhitespaceLength = line.length - line.trimStart().length;
    let fromIndex = 0;

    while (fromIndex <= haystack.length - needle.length) {
      const matchIndex = haystack.indexOf(needle, fromIndex);
      if (matchIndex < 0) break;
      matches.push({
        line: lineIndex,
        column: matchIndex,
        length: needle.length,
        preview: line.trim(),
        textIndex: Math.max(0, matchIndex - leadingWhitespaceLength),
        context: collectSearchContext(lines, lineIndex),
      });
      fromIndex = matchIndex + Math.max(needle.length, 1);
    }
  }
  return matches;
}

function collectSearchContext(
  lines: readonly string[],
  lineIndex: number,
): TerminalSearchContextLine[] {
  const firstLine = Math.max(0, lineIndex - SEARCH_CONTEXT_RADIUS);
  const lastLine = Math.min(lines.length - 1, lineIndex + SEARCH_CONTEXT_RADIUS);
  const context: TerminalSearchContextLine[] = [];
  for (let contextLine = firstLine; contextLine <= lastLine; contextLine += 1) {
    const text = (lines[contextLine] ?? "").trim();
    if (text.length > 0 || contextLine === lineIndex) {
      context.push({ line: contextLine, text });
    }
  }
  return context;
}
