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

export function createCommandInputCaptureState(): CommandInputCaptureState {
  return {
    lineText: "",
    isCapturing: true,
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
