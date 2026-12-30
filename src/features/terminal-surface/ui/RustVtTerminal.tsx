import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type CompositionEvent as ReactCompositionEvent,
  type FormEvent as ReactFormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { TerminalId } from "../../../models";
import { useTheme } from "../../../shared/theme/ThemeContext";
import type { TerminalTheme } from "../../../shared/theme/theme";
import { chordFromKeyboardEvent } from "../../../shared/keyboard";
import { frontendLogger as logger } from "../../../infra";
import type { TerminalBookmark, TerminalProperties } from "../../../features/terminal";
import {
  decodeVtDisplayFrame,
  VT_CELL_BOLD,
  VT_CELL_DIM,
  VT_CELL_HIDDEN,
  VT_CELL_INVERSE,
  VT_CELL_ITALIC,
  VT_CELL_STRIKEOUT,
  VT_CELL_UNDERLINE,
  VT_CELL_WIDE_CHAR,
  VT_CELL_WIDE_CHAR_SPACER,
  VT_MODE_ALT_SCREEN,
  VT_MODE_APP_CURSOR,
  VT_MODE_BRACKETED_PASTE,
  VT_MODE_MOUSE_DRAG,
  VT_MODE_MOUSE_MOTION,
  VT_MODE_MOUSE_REPORTING,
  type VtDisplayFrame,
} from "../application/vtDisplayFrame";
import {
  extractTerminalSelectionText,
  isTerminalCellSelected,
  normalizeTerminalSelection,
  type TerminalSelection,
  type TerminalSelectionPoint,
} from "../application/terminalSelection";
import { createVtGutterRows, getVtRowText } from "../application/vtGutter";
import {
  collectVtLineSearchMatches,
  type TerminalSearchMatch,
  type TerminalSearchResult,
} from "../application/terminalSearch";
import { useTerminalSurfacePorts } from "../state/TerminalSurfacePortsContext";
import { useTerminalViewport } from "../state/TerminalViewportContext";
import { countLines } from "./textTransform";
import { usePasteBatcher } from "./usePasteBatcher";
import {
  encodeTerminalMouseInput,
  encodeTerminalWheelMouseInput,
  filterTerminalInput,
  type TerminalMouseButton,
  type TerminalMouseInput,
} from "./terminalInput";
import { calculateTerminalGridSize } from "./terminalGridSizing";
import {
  calculateTerminalScrollbarLayout,
  getDisplayOffsetForScrollbarThumbTop,
  type TerminalScrollbarLayout,
} from "./terminalScrollbar";
import { buildHistoryInputReplacement } from "./historyInputCompletion";
import {
  consumeTerminalCommandInput,
  consumeTerminalCommandSearchInput,
  createCommandInputCaptureState,
  createCommandSearchInputState,
  linesContainCommand,
} from "./commandHistoryCapture";
import { PasteConfirmDialog } from "./PasteConfirmDialog";
import "./Terminal.css";
import "./RustVtTerminal.css";

export interface TerminalProps {
  terminalId: TerminalId;
  kind?: "local" | "ssh" | "wsl" | "tmux-pane";
  isActive?: boolean;
  isWindowActive?: boolean;
  isConnected: boolean;
  configId: string;
  properties: TerminalProperties;
  bookmarks?: readonly TerminalBookmark[];
  onFocus?: () => void;
}

export interface TerminalRef {
  selectAll: () => void;
  copySelection: () => Promise<void>;
  clear: () => void;
  pasteFromClipboard: () => Promise<void>;
  refreshTui: () => Promise<void>;
}

const COLOR_KIND_MASK = 0xff000000;
const COLOR_VALUE_MASK = 0x00ffffff;
const COLOR_NAMED = 0x01000000;
const COLOR_INDEXED = 0x02000000;
const COLOR_RGB = 0x03000000;

const NAMED_BACKGROUND = 257;
const NAMED_CURSOR = 258;
const NAMED_DIM_BLACK = 259;
const NAMED_BRIGHT_FOREGROUND = 267;
const NAMED_DIM_FOREGROUND = 268;
const ECHO_CONFIRMATION_TIMEOUT_MS = 800;
const TUI_REFRESH_AFTER_RESIZE_MS = 240;
const MIN_COMMAND_LENGTH = 1;

interface PendingCommand {
  command: string;
  timeoutId: number;
}

interface ScrollbarFrameState {
  rows: number;
  historySize: number;
  displayOffset: number;
}

interface ScrollbarDragState {
  pointerId: number;
  startClientY: number;
  startDisplayOffset: number;
  lastRequestedDisplayOffset: number;
  historySize: number;
  maximumThumbTop: number;
}

interface ReportedMouseButton {
  pointerId: number;
  button: TerminalMouseButton;
}

interface CellLayout {
  cellWidth: number;
  cellHeight: number;
  fontFamily: string;
  fontSize: number;
  fontWeightBold: number;
  letterSpacing: number;
}

function calculateCellLayout(
  context: CanvasRenderingContext2D | null,
  properties: TerminalProps["properties"],
) {
  const fontSize = properties.fontSize ?? 14;
  const fontFamily =
    properties.fontFamily ?? "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace";
  const lineHeight = properties.lineHeight ?? 1.25;
  const letterSpacing = properties.letterSpacing ?? 0;
  if (!context) {
    return {
      cellWidth: Math.ceil(fontSize * 0.62),
      cellHeight: Math.ceil(fontSize * lineHeight),
      fontFamily,
      fontSize,
      fontWeightBold: 700,
      letterSpacing,
    } satisfies CellLayout;
  }

  context.font = `${fontSize}px ${fontFamily}`;
  return {
    cellWidth: Math.max(1, Math.ceil(context.measureText("M").width + letterSpacing)),
    cellHeight: Math.max(1, Math.round(fontSize * lineHeight)),
    fontFamily,
    fontSize,
    fontWeightBold: 700,
    letterSpacing,
  } satisfies CellLayout;
}

function paletteFromTheme(theme: TerminalTheme): string[] {
  return [
    theme.black,
    theme.red,
    theme.green,
    theme.yellow,
    theme.blue,
    theme.magenta,
    theme.cyan,
    theme.white,
    theme.brightBlack,
    theme.brightRed,
    theme.brightGreen,
    theme.brightYellow,
    theme.brightBlue,
    theme.brightMagenta,
    theme.brightCyan,
    theme.brightWhite,
  ];
}

function indexedColor(index: number): string {
  if (index >= 232) {
    const value = 8 + (index - 232) * 10;
    return `rgb(${value}, ${value}, ${value})`;
  }
  if (index >= 16) {
    const cube = index - 16;
    const red = Math.floor(cube / 36);
    const green = Math.floor((cube % 36) / 6);
    const blue = cube % 6;
    const component = (value: number) => (value === 0 ? 0 : 55 + value * 40);
    return `rgb(${component(red)}, ${component(green)}, ${component(blue)})`;
  }
  return "";
}

function resolveEncodedColor(
  encoded: number,
  isForeground: boolean,
  theme: TerminalTheme,
  palette: readonly string[],
): string {
  const kind = encoded & COLOR_KIND_MASK;
  const value = encoded & COLOR_VALUE_MASK;
  if (kind === COLOR_RGB) {
    return `rgb(${(value >> 16) & 0xff}, ${(value >> 8) & 0xff}, ${value & 0xff})`;
  }
  if (kind === COLOR_INDEXED) {
    return value < palette.length
      ? palette[value]
      : indexedColor(value) || (isForeground ? theme.foreground : theme.background);
  }
  if (kind === COLOR_NAMED) {
    if (value < palette.length) return palette[value];
    if (value === NAMED_CURSOR) return theme.cursor;
    if (value === NAMED_BACKGROUND) return theme.background;
    if (value === NAMED_BRIGHT_FOREGROUND) return theme.brightWhite;
    if (value === NAMED_DIM_FOREGROUND) return theme.white;
    if (value >= NAMED_DIM_BLACK && value < NAMED_DIM_BLACK + palette.length) {
      return palette[value - NAMED_DIM_BLACK];
    }
    return isForeground ? theme.foreground : theme.background;
  }
  return isForeground ? theme.foreground : theme.background;
}

function encodeKey(event: KeyboardEvent, modeBits: number): string | null {
  if (event.isComposing || event.metaKey) return null;

  const appCursor = (modeBits & VT_MODE_APP_CURSOR) !== 0;
  const cursorPrefix = appCursor ? "\x1bO" : "\x1b[";
  const specialKeys: Record<string, string> = {
    ArrowUp: `${cursorPrefix}A`,
    ArrowDown: `${cursorPrefix}B`,
    ArrowRight: `${cursorPrefix}C`,
    ArrowLeft: `${cursorPrefix}D`,
    Home: `${cursorPrefix}H`,
    End: `${cursorPrefix}F`,
    PageUp: "\x1b[5~",
    PageDown: "\x1b[6~",
    Insert: "\x1b[2~",
    Delete: "\x1b[3~",
    Escape: "\x1b",
    Enter: "\r",
    Tab: event.shiftKey ? "\x1b[Z" : "\t",
    Backspace: "\x7f",
  };

  if (specialKeys[event.key]) {
    const sequence = specialKeys[event.key];
    return event.altKey ? `\x1b${sequence}` : sequence;
  }

  if (event.ctrlKey && event.key.length === 1) {
    const upper = event.key.toUpperCase();
    const code = upper.charCodeAt(0);
    let data: string;
    if (code >= 64 && code <= 95) {
      data = String.fromCharCode(code - 64);
    } else {
      return null;
    }
    return event.altKey ? `\x1b${data}` : data;
  }

  if (event.altKey && event.key.length === 1) {
    return `\x1b${event.key}`;
  }

  return null;
}

function shouldConfirmPaste(text: string): boolean {
  if (!text.includes("\n")) return false;
  return countLines(text).length > 1 || text.length > 50;
}

function frameContainsCommand(frame: VtDisplayFrame, command: string): boolean {
  const needle = normalizeEchoText(command);
  if (!needle || frame.displayOffset !== 0) return false;
  const cursorRow =
    frame.cursorRow >= 0 && frame.cursorRow < frame.rows ? frame.cursorRow : frame.rows - 1;
  const firstRow = Math.max(0, cursorRow - 4);
  let context = "";
  for (let row = firstRow; row <= cursorRow; row += 1) {
    context += getVtRowText(frame, row);
  }
  return normalizeEchoText(context).includes(needle);
}

function normalizeEchoText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function createFullFrameSelection(
  frame: Pick<VtDisplayFrame, "columns" | "rows">,
): TerminalSelection | null {
  if (frame.columns <= 0 || frame.rows <= 0) return null;
  return {
    anchor: { row: 0, column: 0 },
    focus: { row: frame.rows - 1, column: frame.columns - 1 },
  };
}

function getTerminalMouseButton(button: number): TerminalMouseButton | null {
  if (button === 0) return "left";
  if (button === 1) return "middle";
  if (button === 2) return "right";
  return null;
}

const RustVtTerminal = forwardRef<TerminalRef, TerminalProps>(function RustVtTerminal(
  {
    terminalId,
    kind,
    isActive = true,
    isWindowActive = true,
    isConnected,
    properties,
    bookmarks,
    onFocus,
  },
  ref,
) {
  const { currentTheme } = useTheme();
  const surfacePorts = useTerminalSurfacePorts();
  const { register: registerViewport, reportAlternateScreen } = useTerminalViewport();
  const gutterOverlayRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollbarTrackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const frameRef = useRef<VtDisplayFrame | null>(null);
  const scrollbarLayoutRef = useRef<TerminalScrollbarLayout | null>(null);
  const scrollbarDragRef = useRef<ScrollbarDragState | null>(null);
  const reportedMouseButtonRef = useRef<ReportedMouseButton | null>(null);
  const lastReportedMouseCellRef = useRef("");
  const lastRevisionRef = useRef(-1);
  const gutterSignatureRef = useRef("");
  const animationFrameRef = useRef<number | null>(null);
  const resizeTimerRef = useRef<number | null>(null);
  const lastRequestedGridRef = useRef<string>("");
  const selectionRef = useRef<TerminalSelection | null>(null);
  const isSelectAllRef = useRef(false);
  const isSelectingRef = useRef(false);
  const selectionMovedRef = useRef(false);
  const selectionPointerIdRef = useRef<number | null>(null);
  const commandCaptureStateRef = useRef(createCommandInputCaptureState());
  const commandSearchStateRef = useRef(createCommandSearchInputState());
  const pendingCommandsRef = useRef<PendingCommand[]>([]);
  const searchStateRef = useRef<{
    query: string;
    activeIndex: number;
    matches: TerminalSearchMatch[];
  } | null>(null);
  const pendingSearchMatchRef = useRef<TerminalSearchMatch | null>(null);
  const isComposingRef = useRef(false);
  const isReconnectingRef = useRef(false);
  const themeRef = useRef(currentTheme);
  const propertiesRef = useRef(properties);
  const isActiveRef = useRef(isActive);
  const bookmarkSetRef = useRef<Set<number>>(new Set());
  const [isAlternateBufferActive, setIsAlternateBufferActive] = useState(false);
  const [scrollbarFrame, setScrollbarFrame] = useState<ScrollbarFrameState | null>(null);
  const [scrollbarTrackHeight, setScrollbarTrackHeight] = useState(0);
  const [pendingPasteText, setPendingPasteText] = useState<string | null>(null);
  const { enqueuePaste } = usePasteBatcher(terminalId);
  const gutterEnabled = properties.gutterEnabled ?? true;
  const gutterVisible = gutterEnabled && !isAlternateBufferActive;
  const scrollbarLayout =
    scrollbarFrame && !isAlternateBufferActive
      ? calculateTerminalScrollbarLayout({
          rows: scrollbarFrame.rows,
          historySize: scrollbarFrame.historySize,
          displayOffset: scrollbarFrame.displayOffset,
          trackHeight: scrollbarTrackHeight,
        })
      : null;
  scrollbarLayoutRef.current = scrollbarLayout;

  themeRef.current = currentTheme;
  propertiesRef.current = properties;
  isActiveRef.current = isActive;
  bookmarkSetRef.current = new Set(bookmarks?.map((bookmark) => bookmark.line) ?? []);

  useEffect(() => {
    reportAlternateScreen(terminalId, isAlternateBufferActive);
  }, [isAlternateBufferActive, reportAlternateScreen, terminalId]);

  const drawFrame = useCallback((frame: VtDisplayFrame) => {
    const canvas = canvasRef.current;
    const viewport = viewportRef.current;
    if (!canvas || !viewport) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const rect = viewport.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const pixelRatio = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(cssWidth * pixelRatio));
    const pixelHeight = Math.max(1, Math.round(cssHeight * pixelRatio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const theme = themeRef.current;
    const layout = calculateCellLayout(context, propertiesRef.current);
    const palette = paletteFromTheme(theme);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.fillStyle = theme.background;
    context.fillRect(0, 0, cssWidth, cssHeight);
    context.textBaseline = "top";

    for (let row = 0; row < frame.rows; row += 1) {
      for (let column = 0; column < frame.columns; column += 1) {
        const cell = frame.cells[row * frame.columns + column];
        if (!cell || (cell.flags & VT_CELL_WIDE_CHAR_SPACER) !== 0) continue;

        let foreground = resolveEncodedColor(cell.foreground, true, theme, palette);
        let background = resolveEncodedColor(cell.background, false, theme, palette);
        if ((cell.flags & VT_CELL_INVERSE) !== 0) {
          [foreground, background] = [background, foreground];
        }

        const x = column * layout.cellWidth;
        const y = row * layout.cellHeight;
        const cellSpan = (cell.flags & VT_CELL_WIDE_CHAR) !== 0 ? 2 : 1;
        context.fillStyle = background;
        context.fillRect(x, y, layout.cellWidth * cellSpan, layout.cellHeight);

        if ((cell.flags & VT_CELL_HIDDEN) === 0 && cell.text !== " ") {
          const isBold = (cell.flags & VT_CELL_BOLD) !== 0;
          const isItalic = (cell.flags & VT_CELL_ITALIC) !== 0;
          context.font = `${isItalic ? "italic " : ""}${isBold ? layout.fontWeightBold : 400} ${layout.fontSize}px ${layout.fontFamily}`;
          context.fillStyle = foreground;
          context.globalAlpha = (cell.flags & VT_CELL_DIM) !== 0 ? 0.65 : 1;
          context.fillText(cell.text, x, y);
          context.globalAlpha = 1;
        }

        if ((cell.flags & VT_CELL_UNDERLINE) !== 0) {
          context.fillStyle = foreground;
          context.fillRect(x, y + layout.cellHeight - 1, layout.cellWidth, 1);
        }
        if ((cell.flags & VT_CELL_STRIKEOUT) !== 0) {
          context.fillStyle = foreground;
          context.fillRect(x, y + Math.round(layout.cellHeight * 0.55), layout.cellWidth, 1);
        }
      }
    }

    const normalizedSelection = selectionRef.current
      ? normalizeTerminalSelection(selectionRef.current, frame)
      : null;
    if (normalizedSelection) {
      context.fillStyle = theme.cursor;
      context.globalAlpha = 0.28;
      for (let row = normalizedSelection.start.row; row <= normalizedSelection.end.row; row += 1) {
        for (let column = 0; column < frame.columns; column += 1) {
          const cell = frame.cells[row * frame.columns + column];
          if (
            !cell ||
            (cell.flags & VT_CELL_WIDE_CHAR_SPACER) !== 0 ||
            !isTerminalCellSelected(row, column, normalizedSelection, frame.columns)
          ) {
            continue;
          }
          const span = (cell.flags & VT_CELL_WIDE_CHAR) !== 0 ? 2 : 1;
          context.fillRect(
            column * layout.cellWidth,
            row * layout.cellHeight,
            layout.cellWidth * span,
            layout.cellHeight,
          );
        }
      }
      context.globalAlpha = 1;
    }

    if (
      frame.cursorVisible &&
      frame.cursorRow < frame.rows &&
      frame.cursorColumn < frame.columns &&
      isActiveRef.current
    ) {
      const x = frame.cursorColumn * layout.cellWidth;
      const y = frame.cursorRow * layout.cellHeight;
      context.fillStyle = theme.cursor;
      context.globalAlpha = 0.8;
      if (frame.cursorShape === 1) {
        context.fillRect(x, y + layout.cellHeight - 2, layout.cellWidth, 2);
      } else if (frame.cursorShape === 2) {
        context.fillRect(x, y, 2, layout.cellHeight);
      } else if (frame.cursorShape === 3) {
        context.globalAlpha = 1;
        context.strokeStyle = theme.cursor;
        context.lineWidth = 1;
        context.strokeRect(x + 0.5, y + 0.5, layout.cellWidth - 1, layout.cellHeight - 1);
      } else {
        context.fillRect(x, y, layout.cellWidth, layout.cellHeight);
      }
      context.globalAlpha = 1;
    }

    const overlay = gutterOverlayRef.current;
    if (overlay) {
      const gutterRows =
        propertiesRef.current.gutterEnabled === false
          ? []
          : createVtGutterRows(frame, bookmarkSetRef.current);
      if (gutterRows.length === 0) {
        if (gutterSignatureRef.current !== "hidden") {
          gutterSignatureRef.current = "hidden";
          overlay.replaceChildren();
          overlay.style.display = "none";
        }
      } else {
        const signature = `${gutterRows[0]?.line ?? 0}|${gutterRows.length}|${layout.cellHeight}|${[
          ...bookmarkSetRef.current,
        ].join(",")}`;
        if (signature !== gutterSignatureRef.current) {
          gutterSignatureRef.current = signature;
          overlay.style.display = "block";
          const fragment = document.createDocumentFragment();
          for (const { row, line, bookmarked } of gutterRows) {
            const span = document.createElement("span");
            span.className = bookmarked
              ? "terminal-gutter-row terminal-gutter-row--bookmarked"
              : "terminal-gutter-row";
            span.dataset.line = String(line);
            span.style.top = `${row * layout.cellHeight}px`;
            span.style.height = `${layout.cellHeight}px`;
            span.textContent = String(line + 1);
            fragment.appendChild(span);
          }
          overlay.replaceChildren(fragment);
        }
      }
    }
  }, []);

  const scheduleDraw = useCallback(() => {
    if (animationFrameRef.current !== null) return;
    animationFrameRef.current = window.requestAnimationFrame(() => {
      animationFrameRef.current = null;
      const frame = frameRef.current;
      if (frame) drawFrame(frame);
    });
  }, [drawFrame]);

  const removePendingCommand = useCallback((timeoutId: number) => {
    pendingCommandsRef.current = pendingCommandsRef.current.filter(
      (pendingCommand) => pendingCommand.timeoutId !== timeoutId,
    );
  }, []);

  const clearPendingCommands = useCallback(() => {
    for (const pendingCommand of pendingCommandsRef.current) {
      window.clearTimeout(pendingCommand.timeoutId);
    }
    pendingCommandsRef.current = [];
  }, []);

  const confirmPendingCommand = useCallback(
    async (pendingCommand: PendingCommand, verifyScrollback: boolean) => {
      const exists = pendingCommandsRef.current.some(
        (candidate) => candidate.timeoutId === pendingCommand.timeoutId,
      );
      if (!exists) return;

      const frame = frameRef.current;
      if (frame && (frame.modeBits & VT_MODE_ALT_SCREEN) !== 0) {
        removePendingCommand(pendingCommand.timeoutId);
        return;
      }
      if (frame && frameContainsCommand(frame, pendingCommand.command)) {
        removePendingCommand(pendingCommand.timeoutId);
        surfacePorts.history.recordCommand(terminalId, pendingCommand.command);
        return;
      }
      if (!verifyScrollback) return;

      const vt = surfacePorts.vt;
      if (vt) {
        try {
          const lines = await vt.getLines(terminalId);
          if (
            pendingCommandsRef.current.some(
              (candidate) => candidate.timeoutId === pendingCommand.timeoutId,
            ) &&
            linesContainCommand(lines, pendingCommand.command)
          ) {
            removePendingCommand(pendingCommand.timeoutId);
            surfacePorts.history.recordCommand(terminalId, pendingCommand.command);
            return;
          }
        } catch (error) {
          logger.error("rust-vt", "confirmCommandHistory", error);
        }
      }
      removePendingCommand(pendingCommand.timeoutId);
    },
    [removePendingCommand, surfacePorts.history, surfacePorts.vt, terminalId],
  );

  const captureHistoryInput = useCallback(
    (data: string) => {
      const frame = frameRef.current;
      if (frame && (frame.modeBits & VT_MODE_ALT_SCREEN) !== 0) {
        commandCaptureStateRef.current = createCommandInputCaptureState();
        commandSearchStateRef.current = createCommandSearchInputState();
        clearPendingCommands();
        surfacePorts.history.reportCommandInput(terminalId, "", true);
        return;
      }

      const searchState = consumeTerminalCommandSearchInput(commandSearchStateRef.current, data);
      commandSearchStateRef.current = searchState;
      surfacePorts.history.reportCommandInput(
        terminalId,
        searchState.lineText,
        searchState.isReplaceable,
      );
      const result = consumeTerminalCommandInput(commandCaptureStateRef.current, data);
      commandCaptureStateRef.current = result.state;
      for (const command of result.submittedCommands) {
        if (command.length < MIN_COMMAND_LENGTH) continue;
        const timeoutId = window.setTimeout(() => {
          const pendingCommand = pendingCommandsRef.current.find(
            (candidate) => candidate.timeoutId === timeoutId,
          );
          if (pendingCommand) {
            void confirmPendingCommand(pendingCommand, true);
          }
        }, ECHO_CONFIRMATION_TIMEOUT_MS);
        const pendingCommand = { command, timeoutId };
        pendingCommandsRef.current.push(pendingCommand);
        void confirmPendingCommand(pendingCommand, false);
      }
    },
    [clearPendingCommands, confirmPendingCommand, surfacePorts.history, terminalId],
  );

  const writeInput = useCallback(
    (data: string) => {
      const filteredData = filterTerminalInput(kind, data);
      if (!filteredData) return;
      if (!isConnected) {
        if (filteredData === "\r" && !isReconnectingRef.current) {
          isReconnectingRef.current = true;
          void surfacePorts.session.reconnect(terminalId).finally(() => {
            isReconnectingRef.current = false;
          });
        }
        return;
      }
      captureHistoryInput(filteredData);
      void surfacePorts.stream
        .writeBytes(terminalId, new TextEncoder().encode(filteredData))
        .catch((error) => logger.error("rust-vt", "writeInput", error));
    },
    [captureHistoryInput, isConnected, kind, surfacePorts.session, surfacePorts.stream, terminalId],
  );

  const copyCurrentSelection = useCallback(async (): Promise<boolean> => {
    if (isSelectAllRef.current && surfacePorts.vt) {
      try {
        const text = await surfacePorts.vt.getText(terminalId);
        if (!text) return false;
        await surfacePorts.clipboard.writeText(text);
        return true;
      } catch (error) {
        logger.error("rust-vt", "copyAllText", error);
        return false;
      }
    }

    const frame = frameRef.current;
    const selection = selectionRef.current;
    if (!frame || !selection) return false;
    const text = extractTerminalSelectionText(frame, selection);
    if (!text) return false;
    try {
      await surfacePorts.clipboard.writeText(text);
      return true;
    } catch (error) {
      logger.error("rust-vt", "copySelection", error);
      return false;
    }
  }, [surfacePorts.clipboard, surfacePorts.vt, terminalId]);

  useEffect(() => {
    if (!isActive || !isConnected) {
      commandCaptureStateRef.current = createCommandInputCaptureState();
      commandSearchStateRef.current = createCommandSearchInputState();
      surfacePorts.history.reportCommandInput(terminalId, "", true);
    }
    if (!isConnected) {
      clearPendingCommands();
    }
  }, [clearPendingCommands, isActive, isConnected, surfacePorts.history, terminalId]);

  useEffect(
    () => () => {
      clearPendingCommands();
      surfacePorts.history.reportCommandInput(terminalId, "", true);
    },
    [clearPendingCommands, surfacePorts.history, terminalId],
  );

  const selectAll = useCallback(() => {
    isSelectAllRef.current = true;
    const frame = frameRef.current;
    selectionRef.current = frame ? createFullFrameSelection(frame) : null;
    scheduleDraw();
  }, [scheduleDraw]);

  const getCurrentTopLine = useCallback(() => {
    const frame = frameRef.current;
    return frame ? Math.max(0, frame.historySize - frame.displayOffset) : 0;
  }, []);

  const scrollToLine = useCallback(
    (line: number) => {
      const frame = frameRef.current;
      const vt = surfacePorts.vt;
      if (!frame || !vt) return;
      const currentTop = Math.max(0, frame.historySize - frame.displayOffset);
      const maximumLine = frame.historySize + frame.rows - 1;
      const targetLine = Math.min(maximumLine, Math.max(0, line));
      const delta = currentTop - targetLine;
      if (delta === 0) return;
      void vt.scroll(terminalId, delta).catch((error) => {
        logger.error("rust-vt", "scrollToLine", error);
      });
    },
    [surfacePorts.vt, terminalId],
  );

  const applySearchSelection = useCallback(
    (frame: VtDisplayFrame, match: TerminalSearchMatch): boolean => {
      const absoluteStart = Math.max(0, frame.historySize - frame.displayOffset);
      const visibleRow = match.line - absoluteStart;
      if (visibleRow < 0 || visibleRow >= frame.rows) return false;
      const startColumn = Math.min(frame.columns - 1, Math.max(0, match.column));
      const endColumn = Math.min(
        frame.columns - 1,
        Math.max(startColumn, match.column + Math.max(match.length, 1) - 1),
      );
      isSelectAllRef.current = false;
      selectionRef.current = {
        anchor: { row: visibleRow, column: startColumn },
        focus: { row: visibleRow, column: endColumn },
      };
      pendingSearchMatchRef.current = null;
      scheduleDraw();
      return true;
    },
    [scheduleDraw],
  );

  const revealSearchMatch = useCallback(
    (match: TerminalSearchMatch) => {
      pendingSearchMatchRef.current = match;
      scrollToLine(match.line);
      const frame = frameRef.current;
      if (frame) {
        applySearchSelection(frame, match);
      }
    },
    [applySearchSelection, scrollToLine],
  );

  const search = useCallback(
    async (query: string, direction: 1 | -1 | 0): Promise<TerminalSearchResult> => {
      const vt = surfacePorts.vt;
      if (!vt || !query) {
        searchStateRef.current = null;
        return { activeIndex: -1, total: 0, matches: [] };
      }

      const lines = await vt.getLines(terminalId);
      const previous = searchStateRef.current;
      const matches =
        previous?.query === query ? previous.matches : collectVtLineSearchMatches(lines, query);
      let activeIndex = -1;
      if (matches.length > 0) {
        if (previous?.query === query && previous.activeIndex >= 0 && direction !== 0) {
          activeIndex = (previous.activeIndex + direction + matches.length) % matches.length;
        } else {
          const top = getCurrentTopLine();
          const nextIndex = matches.findIndex((match) => match.line >= top);
          activeIndex = nextIndex >= 0 ? nextIndex : direction < 0 ? matches.length - 1 : 0;
        }
        revealSearchMatch(matches[activeIndex]);
      }

      const result = { activeIndex, total: matches.length, matches };
      searchStateRef.current = { query, activeIndex, matches };
      return result;
    },
    [getCurrentTopLine, revealSearchMatch, surfacePorts.vt, terminalId],
  );

  const selectSearchResult = useCallback(
    (index: number): TerminalSearchResult => {
      const state = searchStateRef.current;
      if (!state) return { activeIndex: -1, total: 0, matches: [] };
      const activeIndex =
        state.matches.length === 0 ? -1 : Math.min(state.matches.length - 1, Math.max(0, index));
      if (activeIndex >= 0) {
        revealSearchMatch(state.matches[activeIndex]);
      }
      const result = {
        activeIndex,
        total: state.matches.length,
        matches: state.matches,
      };
      searchStateRef.current = { query: state.query, activeIndex, matches: state.matches };
      return result;
    },
    [revealSearchMatch],
  );

  const clearSearch = useCallback(() => {
    searchStateRef.current = null;
    pendingSearchMatchRef.current = null;
    if (!isSelectingRef.current && !isSelectAllRef.current) {
      selectionRef.current = null;
      scheduleDraw();
    }
  }, [scheduleDraw]);

  const replaceInput = useCallback(
    (currentText: string, command: string): boolean => {
      if (!isConnected) return false;
      const replacement = filterTerminalInput(
        kind,
        buildHistoryInputReplacement(currentText, command),
      );
      if (!replacement) return false;
      commandCaptureStateRef.current = { lineText: command, isCapturing: true };
      commandSearchStateRef.current = { lineText: command, isReplaceable: true };
      void surfacePorts.stream
        .writeBytes(terminalId, new TextEncoder().encode(replacement))
        .catch((error) => logger.error("rust-vt", "replaceInput", error));
      return true;
    },
    [isConnected, kind, surfacePorts.stream, terminalId],
  );

  const scrollToBookmark = useCallback(
    (target: { line: number; text: string }) => {
      scrollToLine(target.line);
    },
    [scrollToLine],
  );

  const toggleBookmarkAtCursor = useCallback(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const line = frame.historySize + frame.cursorRow;
    const text =
      frame.displayOffset === 0 && frame.cursorRow >= 0 && frame.cursorRow < frame.rows
        ? getVtRowText(frame, frame.cursorRow)
        : "";
    surfacePorts.session.toggleBookmark(terminalId, line, text);
  }, [surfacePorts.session, terminalId]);

  const jumpBookmark = useCallback(
    (direction: 1 | -1) => {
      if (!bookmarks || bookmarks.length === 0) return;
      const top = getCurrentTopLine();
      const sorted = [...bookmarks].sort((a, b) => a.line - b.line);
      let target = direction === 1 ? sorted[0] : sorted[sorted.length - 1];
      if (direction === 1) {
        target = sorted.find((bookmark) => bookmark.line > top) ?? sorted[0];
      } else {
        for (let index = sorted.length - 1; index >= 0; index -= 1) {
          if (sorted[index].line < top) {
            target = sorted[index];
            break;
          }
        }
      }
      scrollToBookmark(target);
    },
    [bookmarks, getCurrentTopLine, scrollToBookmark],
  );

  useEffect(
    () =>
      registerViewport(terminalId, {
        getTopLine: getCurrentTopLine,
        scrollToLine,
        scrollToBookmark,
        search,
        selectSearchResult,
        clearSearch,
        replaceInput,
      }),
    [
      clearSearch,
      getCurrentTopLine,
      registerViewport,
      replaceInput,
      scrollToBookmark,
      scrollToLine,
      search,
      selectSearchResult,
      terminalId,
    ],
  );

  const requestPaste = useCallback(
    (text: string) => {
      if (!text || !isConnected) return;
      if (shouldConfirmPaste(text)) {
        setPendingPasteText(text);
        return;
      }
      const bracketedPasteMode =
        ((frameRef.current?.modeBits ?? 0) & VT_MODE_BRACKETED_PASTE) !== 0;
      captureHistoryInput(text);
      enqueuePaste(text, bracketedPasteMode);
    },
    [captureHistoryInput, enqueuePaste, isConnected],
  );

  const pasteImages = useCallback(
    async (files: readonly File[]) => {
      for (const file of files) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const remotePath = await surfacePorts.session.uploadImage(terminalId, file.name, bytes);
          await surfacePorts.stream.writeBytes(terminalId, new TextEncoder().encode(remotePath));
        } catch (error) {
          logger.error("rust-vt", "pasteImage", error);
        }
      }
    },
    [surfacePorts.session, surfacePorts.stream, terminalId],
  );

  const pasteFromClipboard = useCallback(async () => {
    try {
      const text = await surfacePorts.clipboard.readText();
      if (text) {
        requestPaste(text);
        return;
      }
    } catch {
      // Clipboard plugins reject readText when the clipboard has no text
      // representation (for example image-only or empty clipboards).
    }
    if (!isConnected || (kind !== "ssh" && kind !== "tmux-pane")) return;
    const imageItems = await surfacePorts.clipboard.readImages();
    if (imageItems.length > 0) {
      await pasteImages(imageItems);
    }
  }, [isConnected, kind, pasteImages, requestPaste, surfacePorts.clipboard]);

  useImperativeHandle(
    ref,
    () => ({
      selectAll,
      copySelection: async () => {
        await copyCurrentSelection();
      },
      clear: () => undefined,
      pasteFromClipboard,
      refreshTui: async () => {
        await surfacePorts.vt?.refresh(terminalId);
      },
    }),
    [copyCurrentSelection, pasteFromClipboard, selectAll, surfacePorts.vt, terminalId],
  );

  useEffect(() => {
    const vtPort = surfacePorts.vt;
    if (!vtPort) return;
    let isActiveSubscription = true;
    let unsubscribe: (() => void) | undefined;

    void vtPort
      .subscribeDisplay(terminalId, (buffer) => {
        if (!isActiveSubscription) return;
        try {
          const frame = decodeVtDisplayFrame(buffer);
          if (frame.revision <= lastRevisionRef.current) return;
          lastRevisionRef.current = frame.revision;
          frameRef.current = frame;
          setIsAlternateBufferActive((frame.modeBits & VT_MODE_ALT_SCREEN) !== 0);
          setScrollbarFrame((previous) =>
            previous?.rows === frame.rows &&
            previous.historySize === frame.historySize &&
            previous.displayOffset === frame.displayOffset
              ? previous
              : {
                  rows: frame.rows,
                  historySize: frame.historySize,
                  displayOffset: frame.displayOffset,
                },
          );
          if (isSelectAllRef.current) {
            selectionRef.current = createFullFrameSelection(frame);
          } else if (pendingSearchMatchRef.current) {
            applySearchSelection(frame, pendingSearchMatchRef.current);
          } else if (!isSelectingRef.current && selectionRef.current) {
            selectionRef.current = null;
          }
          for (const pendingCommand of [...pendingCommandsRef.current]) {
            void confirmPendingCommand(pendingCommand, false);
          }
          scheduleDraw();
        } catch (error) {
          logger.error("rust-vt", "decodeDisplayFrame", error);
        }
      })
      .then((dispose) => {
        if (isActiveSubscription) {
          unsubscribe = dispose;
        } else {
          dispose();
        }
      })
      .catch((error) => logger.error("rust-vt", "subscribeDisplay", error));

    return () => {
      isActiveSubscription = false;
      unsubscribe?.();
    };
  }, [applySearchSelection, confirmPendingCommand, scheduleDraw, surfacePorts.vt, terminalId]);

  useEffect(() => {
    frameRef.current = null;
    lastRevisionRef.current = -1;
    gutterSignatureRef.current = "";
    lastRequestedGridRef.current = "";
    scrollbarDragRef.current = null;
    reportedMouseButtonRef.current = null;
    lastReportedMouseCellRef.current = "";
    selectionRef.current = null;
    isSelectAllRef.current = false;
    isSelectingRef.current = false;
    selectionMovedRef.current = false;
    selectionPointerIdRef.current = null;
    commandCaptureStateRef.current = createCommandInputCaptureState();
    commandSearchStateRef.current = createCommandSearchInputState();
    clearPendingCommands();
    searchStateRef.current = null;
    pendingSearchMatchRef.current = null;
    isReconnectingRef.current = false;
    setIsAlternateBufferActive(false);
    setScrollbarFrame(null);
  }, [clearPendingCommands, terminalId]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let isEffectActive = true;
    let tuiRefreshTimer: number | null = null;

    const scheduleTuiRefresh = () => {
      if (tuiRefreshTimer !== null) {
        window.clearTimeout(tuiRefreshTimer);
      }
      tuiRefreshTimer = window.setTimeout(() => {
        tuiRefreshTimer = null;
        if (!isEffectActive) return;
        if (
          kind !== "tmux-pane" ||
          ((frameRef.current?.modeBits ?? 0) & VT_MODE_ALT_SCREEN) === 0
        ) {
          return;
        }
        void surfacePorts.vt?.refresh(terminalId).catch((error) => {
          logger.error("rust-vt", "refreshAfterResize", error);
        });
      }, TUI_REFRESH_AFTER_RESIZE_MS);
    };

    const measureAndResize = () => {
      const rect = viewport.getBoundingClientRect();
      const nextTrackHeight = Math.max(0, rect.height);
      setScrollbarTrackHeight((previous) =>
        previous === nextTrackHeight ? previous : nextTrackHeight,
      );
      const currentProperties = propertiesRef.current;
      const layout = calculateCellLayout(
        canvasRef.current?.getContext("2d") ?? null,
        currentProperties,
      );
      const gridSize = calculateTerminalGridSize({
        sizingMode: currentProperties.sizingMode,
        width: rect.width,
        height: rect.height,
        cellWidth: layout.cellWidth,
        cellHeight: layout.cellHeight,
        fixedColumns: currentProperties.cols,
        fixedRows: currentProperties.rows,
      });
      if (!gridSize) return;
      const { columns, rows } = gridSize;
      const signature = `${columns}x${rows}`;
      if (lastRequestedGridRef.current !== signature) {
        lastRequestedGridRef.current = signature;
        // Tmux derives its control-client window size from the fitted leaf
        // dimensions. Without this report the pane and the Alacritty grid can
        // settle at different widths, leaving stale cells during TUI repaints.
        surfacePorts.session.reportSize(terminalId, rows, columns);
        void surfacePorts.session
          .resize(terminalId, rows, columns)
          .catch((error) => {
            logger.error("rust-vt", "resize", error);
          })
          .finally(() => {
            if (isEffectActive && kind === "tmux-pane") {
              scheduleTuiRefresh();
            }
          });
      }
      scheduleDraw();
    };

    const scheduleResize = () => {
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
      }
      resizeTimerRef.current = window.setTimeout(measureAndResize, 80);
    };

    const observer = new ResizeObserver(scheduleResize);
    observer.observe(viewport);
    scheduleResize();

    return () => {
      isEffectActive = false;
      observer.disconnect();
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
      }
      if (tuiRefreshTimer !== null) {
        window.clearTimeout(tuiRefreshTimer);
      }
    };
  }, [
    kind,
    properties.cols,
    properties.fontFamily,
    properties.fontSize,
    properties.letterSpacing,
    properties.lineHeight,
    properties.rows,
    properties.sizingMode,
    scheduleDraw,
    surfacePorts.session,
    surfacePorts.vt,
    terminalId,
  ]);

  useEffect(() => {
    gutterSignatureRef.current = "";
    scheduleDraw();
  }, [bookmarks, currentTheme, isWindowActive, properties, scheduleDraw]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (isActive) {
      window.requestAnimationFrame(() => input.focus());
    } else {
      input.blur();
    }
  }, [isActive]);

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing) return;
      const chord = chordFromKeyboardEvent(event.nativeEvent);
      if (surfacePorts.keyboard.shouldBlockAppChord(chord)) return;

      if (event.shiftKey && event.key === "Insert" && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        void pasteFromClipboard();
        return;
      }

      const action = surfacePorts.keyboard.resolveTerminalAction(chord);
      if (action === "terminal.paste") {
        event.preventDefault();
        void pasteFromClipboard();
        return;
      }
      if (action === "terminal.copy") {
        event.preventDefault();
        void copyCurrentSelection();
        return;
      }
      if (action === "terminal.selectAll") {
        event.preventDefault();
        selectAll();
        return;
      }
      if (action === "terminal.clear") {
        event.preventDefault();
        clearSearch();
        selectionRef.current = null;
        surfacePorts.session.clearBookmarks(terminalId);
        scheduleDraw();
        return;
      }
      if (action === "bookmark.toggle") {
        event.preventDefault();
        toggleBookmarkAtCursor();
        return;
      }
      if (action === "bookmark.next") {
        event.preventDefault();
        jumpBookmark(1);
        return;
      }
      if (action === "bookmark.prev") {
        event.preventDefault();
        jumpBookmark(-1);
        return;
      }
      if (action) {
        event.preventDefault();
        return;
      }

      const data = encodeKey(event.nativeEvent, frameRef.current?.modeBits ?? 0);
      if (!data) return;
      event.preventDefault();
      writeInput(data);
    },
    [
      clearSearch,
      copyCurrentSelection,
      jumpBookmark,
      pasteFromClipboard,
      scheduleDraw,
      selectAll,
      surfacePorts.keyboard,
      surfacePorts.session,
      terminalId,
      toggleBookmarkAtCursor,
      writeInput,
    ],
  );

  const handleInput = useCallback(
    (event: ReactFormEvent<HTMLTextAreaElement>) => {
      const input = event.currentTarget;
      if (isComposingRef.current) return;
      const text = input.value;
      input.value = "";
      if (text) writeInput(text);
    },
    [writeInput],
  );

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
  }, []);

  const handleCompositionEnd = useCallback(
    (event: ReactCompositionEvent<HTMLTextAreaElement>) => {
      isComposingRef.current = false;
      event.currentTarget.value = "";
      if (event.data) writeInput(event.data);
    },
    [writeInput],
  );

  const handlePaste = useCallback(
    async (event: ReactClipboardEvent<HTMLTextAreaElement>) => {
      const text = event.clipboardData.getData("text/plain");
      if (text) {
        event.preventDefault();
        requestPaste(text);
        return;
      }
      if (kind !== "ssh" && kind !== "tmux-pane") return;

      event.preventDefault();
      event.stopPropagation();
      const imageItems = await surfacePorts.clipboard.readImages(event.nativeEvent);
      await pasteImages(imageItems);
    },
    [kind, pasteImages, requestPaste, surfacePorts.clipboard],
  );

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      if (event.deltaY === 0) return;
      event.preventDefault();

      const frame = frameRef.current;
      const viewport = viewportRef.current;
      if (frame && viewport) {
        const rect = viewport.getBoundingClientRect();
        const layout = calculateCellLayout(
          canvasRef.current?.getContext("2d") ?? null,
          propertiesRef.current,
        );
        const column = Math.min(
          frame.columns - 1,
          Math.max(0, Math.floor((event.clientX - rect.left) / layout.cellWidth)),
        );
        const row = Math.min(
          frame.rows - 1,
          Math.max(0, Math.floor((event.clientY - rect.top) / layout.cellHeight)),
        );
        const mouseInput = encodeTerminalWheelMouseInput({
          direction: event.deltaY < 0 ? "up" : "down",
          column,
          row,
          modeBits: frame.modeBits,
          isShiftKey: event.shiftKey,
          isAltKey: event.altKey,
          isControlKey: event.ctrlKey,
        });
        if (mouseInput) {
          if (isConnected) {
            void surfacePorts.stream
              .writeBytes(terminalId, new TextEncoder().encode(mouseInput))
              .catch((error) => logger.error("rust-vt", "wheelMouseInput", error));
          }
          return;
        }
      }

      const lines = properties.mouseWheelScrollLines ?? 3;
      const delta = event.deltaY < 0 ? lines : -lines;
      void surfacePorts.vt?.scroll(terminalId, delta).catch((error) => {
        logger.error("rust-vt", "scroll", error);
      });
    },
    [
      isConnected,
      properties.mouseWheelScrollLines,
      surfacePorts.stream,
      surfacePorts.vt,
      terminalId,
    ],
  );

  const handleScrollbarPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const frame = frameRef.current;
      const track = scrollbarTrackRef.current;
      const layout = scrollbarLayoutRef.current;
      if (!frame || !track || !layout) return;

      event.preventDefault();
      event.stopPropagation();
      const isThumb = (event.target as Element | null)?.closest(".rust-vt-scrollbar-thumb");
      const targetDisplayOffset = isThumb
        ? layout.displayOffset
        : getDisplayOffsetForScrollbarThumbTop(
            event.clientY - track.getBoundingClientRect().top - layout.thumbHeight / 2,
            layout,
          );
      scrollbarDragRef.current = {
        pointerId: event.pointerId,
        startClientY: event.clientY,
        startDisplayOffset: targetDisplayOffset,
        lastRequestedDisplayOffset: targetDisplayOffset,
        historySize: layout.historySize,
        maximumThumbTop: layout.maximumThumbTop,
      };
      track.setPointerCapture(event.pointerId);

      const delta = targetDisplayOffset - frame.displayOffset;
      if (delta === 0) return;
      void surfacePorts.vt?.scroll(terminalId, delta).catch((error) => {
        logger.error("rust-vt", "scrollbar", error);
      });
    },
    [surfacePorts.vt, terminalId],
  );

  const handleScrollbarPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = scrollbarDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      event.preventDefault();
      event.stopPropagation();
      const displayOffsetDelta =
        drag.maximumThumbTop <= 0
          ? 0
          : (-(event.clientY - drag.startClientY) / drag.maximumThumbTop) * drag.historySize;
      const targetDisplayOffset = Math.min(
        drag.historySize,
        Math.max(0, Math.round(drag.startDisplayOffset + displayOffsetDelta)),
      );
      const scrollDelta = targetDisplayOffset - drag.lastRequestedDisplayOffset;
      if (scrollDelta === 0) return;
      drag.lastRequestedDisplayOffset = targetDisplayOffset;
      void surfacePorts.vt?.scroll(terminalId, scrollDelta).catch((error) => {
        logger.error("rust-vt", "scrollbar", error);
      });
    },
    [surfacePorts.vt, terminalId],
  );

  const finishScrollbarPointer = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = scrollbarDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    scrollbarDragRef.current = null;
  }, []);

  const handleGutterLineClick = useCallback(
    (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const row = target?.closest<HTMLElement>(".terminal-gutter-row");
      if (!row || row.dataset.line === undefined) return;
      const frame = frameRef.current;
      if (!frame) return;
      const line = Number(row.dataset.line);
      if (!Number.isInteger(line)) return;
      const visibleRow = line - Math.max(0, frame.historySize - frame.displayOffset);
      const text =
        visibleRow >= 0 && visibleRow < frame.rows ? getVtRowText(frame, visibleRow) : "";
      surfacePorts.session.toggleBookmark(terminalId, line, text);
      onFocus?.();
      inputRef.current?.focus();
    },
    [onFocus, surfacePorts.session, terminalId],
  );

  useEffect(() => {
    const overlay = gutterOverlayRef.current;
    if (!overlay) return;
    overlay.addEventListener("click", handleGutterLineClick);
    return () => overlay.removeEventListener("click", handleGutterLineClick);
  }, [handleGutterLineClick]);

  const getSelectionPoint = useCallback(
    (clientX: number, clientY: number): TerminalSelectionPoint | null => {
      const frame = frameRef.current;
      const viewport = viewportRef.current;
      const context = canvasRef.current?.getContext("2d") ?? null;
      if (!frame || !viewport) return null;
      const rect = viewport.getBoundingClientRect();
      const layout = calculateCellLayout(context, propertiesRef.current);
      const column = Math.min(
        frame.columns - 1,
        Math.max(0, Math.floor((clientX - rect.left) / layout.cellWidth)),
      );
      const row = Math.min(
        frame.rows - 1,
        Math.max(0, Math.floor((clientY - rect.top) / layout.cellHeight)),
      );
      return { row, column };
    },
    [],
  );

  const writeTerminalMouseInput = useCallback(
    (input: TerminalMouseInput) => {
      const encoded = encodeTerminalMouseInput(input);
      if (!encoded || !isConnected) return;
      void surfacePorts.stream
        .writeBytes(terminalId, new TextEncoder().encode(encoded))
        .catch((error) => logger.error("rust-vt", "mouseInput", error));
    },
    [isConnected, surfacePorts.stream, terminalId],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement | null)?.closest(".terminal-gutter-overlay")) return;
      const point = getSelectionPoint(event.clientX, event.clientY);
      if (!point) return;

      const frame = frameRef.current;
      const mouseButton = getTerminalMouseButton(event.button);
      if (frame && mouseButton && (frame.modeBits & VT_MODE_MOUSE_REPORTING) !== 0) {
        event.preventDefault();
        onFocus?.();
        inputRef.current?.focus();
        reportedMouseButtonRef.current = {
          pointerId: event.pointerId,
          button: mouseButton,
        };
        lastReportedMouseCellRef.current = `${mouseButton}:${point.column}:${point.row}`;
        event.currentTarget.setPointerCapture(event.pointerId);
        writeTerminalMouseInput({
          action: "press",
          button: mouseButton,
          column: point.column,
          row: point.row,
          modeBits: frame.modeBits,
          isShiftKey: event.shiftKey,
          isAltKey: event.altKey,
          isControlKey: event.ctrlKey,
        });
        return;
      }

      if (event.button !== 0) return;
      isSelectAllRef.current = false;
      pendingSearchMatchRef.current = null;
      selectionRef.current = { anchor: point, focus: point };
      isSelectingRef.current = true;
      selectionMovedRef.current = false;
      selectionPointerIdRef.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      scheduleDraw();
    },
    [getSelectionPoint, onFocus, scheduleDraw, writeTerminalMouseInput],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const frame = frameRef.current;
      const point = getSelectionPoint(event.clientX, event.clientY);
      const reportedButton = reportedMouseButtonRef.current;
      if (frame && point) {
        const hasAnyMotion = (frame.modeBits & VT_MODE_MOUSE_MOTION) !== 0;
        const canReportMotion =
          (reportedButton !== null &&
            (frame.modeBits & (VT_MODE_MOUSE_MOTION | VT_MODE_MOUSE_DRAG)) !== 0) ||
          (reportedButton === null && hasAnyMotion);
        if (canReportMotion) {
          const cellKey = `${reportedButton?.button ?? "none"}:${point.column}:${point.row}:${Number(event.shiftKey)}:${Number(event.altKey)}:${Number(event.ctrlKey)}`;
          event.preventDefault();
          if (lastReportedMouseCellRef.current !== cellKey) {
            lastReportedMouseCellRef.current = cellKey;
            writeTerminalMouseInput({
              action: "motion",
              button: reportedButton?.button,
              column: point.column,
              row: point.row,
              modeBits: frame.modeBits,
              isShiftKey: event.shiftKey,
              isAltKey: event.altKey,
              isControlKey: event.ctrlKey,
            });
          }
          return;
        }
      }

      const selection = selectionRef.current;
      if (
        !isSelectingRef.current ||
        !selection ||
        selectionPointerIdRef.current !== event.pointerId
      ) {
        return;
      }
      if (!point) return;
      if (point.row !== selection.focus.row || point.column !== selection.focus.column) {
        selectionMovedRef.current = true;
      }
      selectionRef.current = { anchor: selection.anchor, focus: point };
      scheduleDraw();
    },
    [getSelectionPoint, scheduleDraw, writeTerminalMouseInput],
  );

  const finishReportedMouseButton = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): boolean => {
      const reportedButton = reportedMouseButtonRef.current;
      if (!reportedButton || reportedButton.pointerId !== event.pointerId) return false;

      const point = getSelectionPoint(event.clientX, event.clientY);
      const frame = frameRef.current;
      if (frame && point) {
        writeTerminalMouseInput({
          action: "release",
          button: reportedButton.button,
          column: point.column,
          row: point.row,
          modeBits: frame.modeBits,
          isShiftKey: event.shiftKey,
          isAltKey: event.altKey,
          isControlKey: event.ctrlKey,
        });
      }
      reportedMouseButtonRef.current = null;
      lastReportedMouseCellRef.current = "";
      event.preventDefault();
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      return true;
    },
    [getSelectionPoint, writeTerminalMouseInput],
  );

  const finishPointerSelection = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (finishReportedMouseButton(event)) return;
      if (!isSelectingRef.current || selectionPointerIdRef.current !== event.pointerId) {
        return;
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      isSelectingRef.current = false;
      selectionPointerIdRef.current = null;
      if (selectionMovedRef.current) {
        void copyCurrentSelection();
      } else {
        selectionRef.current = null;
      }
      selectionMovedRef.current = false;
      scheduleDraw();
    },
    [copyCurrentSelection, finishReportedMouseButton, scheduleDraw],
  );

  const cancelPointerSelection = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (finishReportedMouseButton(event)) return;
      if (selectionPointerIdRef.current !== event.pointerId) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      selectionRef.current = null;
      isSelectingRef.current = false;
      selectionMovedRef.current = false;
      selectionPointerIdRef.current = null;
      scheduleDraw();
    },
    [finishReportedMouseButton, scheduleDraw],
  );

  const handleConfirmPaste = useCallback(
    (text: string) => {
      setPendingPasteText(null);
      const bracketedPasteMode =
        ((frameRef.current?.modeBits ?? 0) & VT_MODE_BRACKETED_PASTE) !== 0;
      if (isConnected) {
        captureHistoryInput(text);
      }
      enqueuePaste(text, bracketedPasteMode);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    },
    [captureHistoryInput, enqueuePaste, isConnected],
  );

  const handleCancelPaste = useCallback(() => {
    setPendingPasteText(null);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  return (
    <div
      className={`terminal-host${gutterVisible ? "" : " terminal-host--no-gutter"} rust-vt-terminal`}
      onMouseDown={(event) => {
        if ((event.target as HTMLElement | null)?.closest(".terminal-gutter-overlay")) return;
        event.preventDefault();
        onFocus?.();
        inputRef.current?.focus();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerSelection}
      onPointerCancel={cancelPointerSelection}
      onWheel={handleWheel}
    >
      <div ref={gutterOverlayRef} className="terminal-gutter-overlay" aria-hidden="true" />
      <div ref={viewportRef} className="rust-vt-viewport">
        <canvas ref={canvasRef} className="rust-vt-canvas" aria-hidden="true" />
        <textarea
          ref={inputRef}
          className="rust-vt-input"
          aria-label="Terminal input"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          onCompositionStart={handleCompositionStart}
          onCompositionEnd={handleCompositionEnd}
          onPaste={handlePaste}
        />
      </div>
      <div
        ref={scrollbarTrackRef}
        className={`rust-vt-scrollbar${scrollbarLayout ? "" : " rust-vt-scrollbar--inactive"}`}
        role="scrollbar"
        aria-label="Terminal scrollback"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={scrollbarLayout?.historySize ?? 0}
        aria-valuenow={
          scrollbarLayout ? scrollbarLayout.historySize - scrollbarLayout.displayOffset : 0
        }
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={handleScrollbarPointerDown}
        onPointerMove={handleScrollbarPointerMove}
        onPointerUp={finishScrollbarPointer}
        onPointerCancel={finishScrollbarPointer}
        onLostPointerCapture={finishScrollbarPointer}
      >
        {scrollbarLayout ? (
          <div
            className="rust-vt-scrollbar-thumb"
            style={{
              height: `${scrollbarLayout.thumbHeight}px`,
              transform: `translateY(${scrollbarLayout.thumbTop}px)`,
            }}
          />
        ) : null}
      </div>
      <PasteConfirmDialog
        isOpen={pendingPasteText !== null}
        text={pendingPasteText ?? ""}
        onConfirm={handleConfirmPaste}
        onCancel={handleCancelPaste}
      />
    </div>
  );
});

export default RustVtTerminal;
