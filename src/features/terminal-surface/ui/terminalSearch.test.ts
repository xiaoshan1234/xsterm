/** @vitest-environment jsdom */

import { afterEach, describe, expect, it } from "vitest";
import { Terminal } from "@xterm/xterm";
import { collectTerminalSearchMatches } from "./terminalSearch";

const terminals: Terminal[] = [];

afterEach(() => {
  for (const terminal of terminals.splice(0)) terminal.dispose();
});

async function createTerminal(content = ""): Promise<Terminal> {
  const terminal = new Terminal({ cols: 30, rows: 8 });
  terminals.push(terminal);
  if (content) {
    await new Promise<void>((resolve) => terminal.write(content, resolve));
  }
  return terminal;
}

describe("collectTerminalSearchMatches", () => {
  it("finds every case-insensitive match with buffer columns", async () => {
    const terminal = await createTerminal("Alpha beta\r\nbeta ALPHA\r\nalpha");

    const matches = collectTerminalSearchMatches(terminal, "alpha");

    expect(matches).toEqual([
      { line: 0, column: 0, length: 5, preview: "Alpha beta" },
      { line: 1, column: 5, length: 5, preview: "beta ALPHA" },
      { line: 2, column: 0, length: 5, preview: "alpha" },
    ]);
  });

  it("uses terminal cell widths for wide characters", async () => {
    const terminal = await createTerminal("你好 alpha");

    const [match] = collectTerminalSearchMatches(terminal, "你好");

    expect(match).toMatchObject({ line: 0, column: 0, length: 4 });
  });

  it("returns no matches for an empty query or alternate-screen TUI", async () => {
    const terminal = await createTerminal("");
    expect(collectTerminalSearchMatches(terminal, "")).toEqual([]);

    await new Promise<void>((resolve) =>
      terminal.write("\u001b[?1049h\u001b[2J\u001b[Halpha", resolve),
    );
    expect(collectTerminalSearchMatches(terminal, "alpha")).toEqual([]);
  });
});
