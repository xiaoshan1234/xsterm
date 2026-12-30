const MAX_CAPTURED_COMMAND_LENGTH = 16_384;
const ESC = "\x1b";

export interface CommandInputCaptureState {
  lineText: string;
  isCapturing: boolean;
}

export interface CommandInputCaptureResult {
  state: CommandInputCaptureState;
  submittedCommands: string[];
}

export interface CommandSearchInputState {
  lineText: string;
  isReplaceable: boolean;
}

export function createCommandInputCaptureState(): CommandInputCaptureState {
  return {
    lineText: "",
    isCapturing: true,
  };
}

export function createCommandSearchInputState(): CommandSearchInputState {
  return {
    lineText: "",
    isReplaceable: true,
  };
}

/**
 * Tracks only ordinary, echoed shell input. Cursor/editing escape sequences,
 * completion and TUI control sequences disable the current line so partial or
 * transformed commands are not written to history.
 */
export function consumeTerminalCommandInput(
  state: CommandInputCaptureState,
  input: string,
): CommandInputCaptureResult {
  let lineText = state.lineText;
  let isCapturing = state.isCapturing;
  const submittedCommands: string[] = [];

  for (const character of Array.from(input)) {
    if (character === ESC) {
      lineText = "";
      isCapturing = false;
      continue;
    }

    if (character === "\r" || character === "\n") {
      const command = lineText.trim();
      if (isCapturing && command) {
        submittedCommands.push(command);
      }
      lineText = "";
      isCapturing = true;
      continue;
    }

    if (character === "\x03" || character === "\x15") {
      lineText = "";
      isCapturing = true;
      continue;
    }

    if (character === "\x7f" || character === "\b") {
      if (isCapturing) {
        const characters = Array.from(lineText);
        characters.pop();
        lineText = characters.join("");
      }
      continue;
    }

    if (character === "\x0c") {
      continue;
    }

    if (character === "\t" || character.charCodeAt(0) < 0x20) {
      lineText = "";
      isCapturing = false;
      continue;
    }

    if (!isCapturing) continue;
    lineText += character;
    if (lineText.length > MAX_CAPTURED_COMMAND_LENGTH) {
      lineText = "";
      isCapturing = false;
    }
  }

  return {
    state: { lineText, isCapturing },
    submittedCommands,
  };
}

/**
 * Tracks the visible command line for live History matching. Unlike history
 * recording, terminal protocol sequences such as focus events and bracketed
 * paste are ignored instead of permanently disabling subsequent input.
 */
export function consumeTerminalCommandSearchInput(
  state: CommandSearchInputState,
  input: string,
): CommandSearchInputState {
  let lineText = state.lineText;
  let isReplaceable = state.isReplaceable;
  let index = 0;

  while (index < input.length) {
    const character = input[index];
    if (character === ESC) {
      const csi = readCsiSequence(input, index);
      if (csi) {
        if (csi !== "\x1b[I" && csi !== "\x1b[O" && csi !== "\x1b[200~" && csi !== "\x1b[201~") {
          lineText = "";
          isReplaceable = false;
        }
        index += csi.length;
        continue;
      }

      const ss3 = readSs3Sequence(input, index);
      if (ss3) {
        lineText = "";
        isReplaceable = false;
        index += ss3.length;
        continue;
      }

      lineText = "";
      isReplaceable = false;
      index += Math.min(2, input.length - index);
      continue;
    }

    const codePoint = input.codePointAt(index);
    if (codePoint === undefined) break;
    const value = String.fromCodePoint(codePoint);
    index += value.length;

    if (value === "\r" || value === "\n" || value === "\x03" || value === "\x15") {
      lineText = "";
      isReplaceable = true;
      continue;
    }

    if (value === "\x7f" || value === "\b") {
      const characters = Array.from(lineText);
      characters.pop();
      lineText = characters.join("");
      continue;
    }

    if (value === "\x0c") continue;

    if (value === "\t" || codePoint < 0x20) {
      lineText = "";
      isReplaceable = false;
      continue;
    }

    lineText += value;
    if (lineText.length > MAX_CAPTURED_COMMAND_LENGTH) {
      lineText = "";
      isReplaceable = false;
    }
  }

  return { lineText, isReplaceable };
}

export function linesContainCommand(lines: readonly string[], command: string): boolean {
  const needle = normalizeEchoText(command);
  if (!needle) return false;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const firstLine = Math.max(0, index - 4);
    let windowText = "";
    for (let line = firstLine; line <= index; line += 1) {
      windowText += lines[line] ?? "";
    }
    if (normalizeEchoText(windowText).includes(needle)) {
      return true;
    }
  }
  return false;
}

function normalizeEchoText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function readCsiSequence(input: string, start: number): string {
  if (!input.startsWith(`${ESC}[`, start)) return "";
  let end = start + 2;
  while (end < input.length) {
    const code = input.charCodeAt(end);
    end += 1;
    if (code >= 0x40 && code <= 0x7e) {
      return input.slice(start, end);
    }
  }
  return input.slice(start);
}

function readSs3Sequence(input: string, start: number): string {
  if (!input.startsWith(`${ESC}O`, start) || start + 2 >= input.length) return "";
  return input.slice(start, start + 3);
}
