import type { Terminal as XTerm } from "@xterm/xterm";
import type { TerminalId } from "../../../models";
import { normalizeCapturedScrollback } from "./scrollback";

const REFRESH_SCROLLBACK_LINES = 2000;
const RESIZE_REDRAW_DELAY_MS = 40;

interface RefreshTuiPorts {
  isTmux: boolean;
  capturePane: (terminalId: TerminalId, lines: number) => Promise<string>;
  resize: (terminalId: TerminalId, rows: number, cols: number) => Promise<void>;
  isCurrent?: () => boolean;
  redrawDelayMs?: number;
}

export type RefreshTuiResult = "snapshot" | "redraw" | "refresh" | "cancelled";

function writeAsync(terminal: XTerm, text: string): Promise<void> {
  return new Promise((resolve) => terminal.write(text, resolve));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function redrawAlternateScreen(
  terminal: XTerm,
  terminalId: TerminalId,
  ports: RefreshTuiPorts,
): Promise<RefreshTuiResult> {
  terminal.reset();

  const rows = terminal.rows;
  const cols = terminal.cols;
  const nudgedRows = rows > 1 ? rows - 1 : rows + 1;
  let backendResized = false;
  let cancelled: boolean;
  let restoreError: unknown;

  try {
    terminal.resize(cols, nudgedRows);
    await ports.resize(terminalId, nudgedRows, cols);
    backendResized = true;
    await delay(ports.redrawDelayMs ?? RESIZE_REDRAW_DELAY_MS);
  } finally {
    cancelled = ports.isCurrent !== undefined && !ports.isCurrent();
    if (!cancelled) {
      terminal.resize(cols, rows);
    }
    if (backendResized) {
      try {
        await ports.resize(terminalId, rows, cols);
      } catch (error) {
        if (!cancelled) restoreError = error;
      }
    }
  }

  if (cancelled) return "cancelled";
  if (restoreError !== undefined) throw restoreError;
  terminal.refresh(0, Math.max(terminal.rows - 1, 0));
  return "redraw";
}

/**
 * Rebuilds a terminal surface without restarting its backend session.
 *
 * tmux panes have authoritative screen state on the server, so their captured
 * screen is replayed after clearing xterm. Alternate-screen TUIs on direct
 * local/SSH sessions are repainted by a temporary PTY resize, which normally
 * sends SIGWINCH to the application.
 */
export async function refreshTui(
  terminal: XTerm,
  terminalId: TerminalId,
  ports: RefreshTuiPorts,
): Promise<RefreshTuiResult> {
  const wasAlternateScreen = terminal.buffer.active.type === "alternate";

  if (ports.isTmux) {
    try {
      const snapshot = await ports.capturePane(terminalId, REFRESH_SCROLLBACK_LINES);
      if (ports.isCurrent && !ports.isCurrent()) return "cancelled";

      terminal.reset();
      const replay = snapshot ? normalizeCapturedScrollback(snapshot) : "";
      if (replay) {
        await writeAsync(terminal, replay);
      }
      terminal.scrollToBottom();
      terminal.refresh(0, Math.max(terminal.rows - 1, 0));
      return "snapshot";
    } catch (error) {
      console.warn("[xsterm] Failed to capture tmux pane while refreshing TUI:", error);
    }
  }

  if (wasAlternateScreen) {
    return redrawAlternateScreen(terminal, terminalId, ports);
  }

  terminal.refresh(0, Math.max(terminal.rows - 1, 0));
  return "refresh";
}
