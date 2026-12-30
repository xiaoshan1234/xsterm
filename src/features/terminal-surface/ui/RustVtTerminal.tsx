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
import { useTheme } from "../../../shared/theme/ThemeContext";
import type { TerminalTheme } from "../../../shared/theme/theme";
import { chordFromKeyboardEvent } from "../../../shared/keyboard";
import { frontendLogger as logger } from "../../../infra";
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
import { useTerminalSurfacePorts } from "../state/TerminalSurfacePortsContext";
import { countLines } from "./textTransform";
import { usePasteBatcher } from "./usePasteBatcher";
import { filterTerminalInput } from "./terminalInput";
import { PasteConfirmDialog } from "./PasteConfirmDialog";
import type { TerminalProps, TerminalRef } from "./Terminal";
import "./RustVtTerminal.css";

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

function createFullFrameSelection(
  frame: Pick<VtDisplayFrame, "columns" | "rows">,
): TerminalSelection | null {
  if (frame.columns <= 0 || frame.rows <= 0) return null;
  return {
    anchor: { row: 0, column: 0 },
    focus: { row: frame.rows - 1, column: frame.columns - 1 },
  };
}

const RustVtTerminal = forwardRef<TerminalRef, TerminalProps>(function RustVtTerminal(
  {
    terminalId,
    kind,
    isActive = true,
    isWindowActive: _isWindowActive = true,
    isConnected,
    properties,
    bookmarks,
    onFocus,
  },
  ref,
) {
  const { currentTheme } = useTheme();
  const surfacePorts = useTerminalSurfacePorts();
  const gutterOverlayRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const frameRef = useRef<VtDisplayFrame | null>(null);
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
  const isComposingRef = useRef(false);
  const isReconnectingRef = useRef(false);
  const themeRef = useRef(currentTheme);
  const propertiesRef = useRef(properties);
  const isActiveRef = useRef(isActive);
  const bookmarkSetRef = useRef<Set<number>>(new Set());
  const [isAlternateBufferActive, setIsAlternateBufferActive] = useState(false);
  const [pendingPasteText, setPendingPasteText] = useState<string | null>(null);
  const { enqueuePaste } = usePasteBatcher(terminalId);
  const gutterEnabled = properties.gutterEnabled ?? true;
  const gutterVisible = gutterEnabled && !isAlternateBufferActive;

  themeRef.current = currentTheme;
  propertiesRef.current = properties;
  isActiveRef.current = isActive;
  bookmarkSetRef.current = new Set(bookmarks?.map((bookmark) => bookmark.line) ?? []);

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
      void surfacePorts.stream
        .writeBytes(terminalId, new TextEncoder().encode(filteredData))
        .catch((error) => logger.error("rust-vt", "writeInput", error));
    },
    [isConnected, kind, surfacePorts.session, surfacePorts.stream, terminalId],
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

  const selectAll = useCallback(() => {
    isSelectAllRef.current = true;
    const frame = frameRef.current;
    selectionRef.current = frame ? createFullFrameSelection(frame) : null;
    scheduleDraw();
  }, [scheduleDraw]);

  const requestPaste = useCallback(
    (text: string) => {
      if (!text || !isConnected) return;
      if (shouldConfirmPaste(text)) {
        setPendingPasteText(text);
        return;
      }
      const bracketedPasteMode =
        ((frameRef.current?.modeBits ?? 0) & VT_MODE_BRACKETED_PASTE) !== 0;
      enqueuePaste(text, bracketedPasteMode);
    },
    [enqueuePaste, isConnected],
  );

  const pasteFromClipboard = useCallback(async () => {
    try {
      const text = await surfacePorts.clipboard.readText();
      requestPaste(text);
    } catch (error) {
      logger.error("rust-vt", "pasteFromClipboard", error);
    }
  }, [requestPaste, surfacePorts.clipboard]);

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
          if (isSelectAllRef.current) {
            selectionRef.current = createFullFrameSelection(frame);
          } else if (!isSelectingRef.current && selectionRef.current) {
            selectionRef.current = null;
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
  }, [scheduleDraw, surfacePorts.vt, terminalId]);

  useEffect(() => {
    frameRef.current = null;
    lastRevisionRef.current = -1;
    gutterSignatureRef.current = "";
    lastRequestedGridRef.current = "";
    selectionRef.current = null;
    isSelectAllRef.current = false;
    isSelectingRef.current = false;
    selectionMovedRef.current = false;
    selectionPointerIdRef.current = null;
    isReconnectingRef.current = false;
    setIsAlternateBufferActive(false);
  }, [terminalId]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const measureAndResize = () => {
      const rect = viewport.getBoundingClientRect();
      const currentProperties = propertiesRef.current;
      const layout = calculateCellLayout(
        canvasRef.current?.getContext("2d") ?? null,
        currentProperties,
      );
      const isFixed = currentProperties.sizingMode === "fixed";
      const columns = isFixed
        ? Math.max(2, currentProperties.cols ?? 80)
        : Math.max(2, Math.floor(rect.width / layout.cellWidth));
      const rows = isFixed
        ? Math.max(1, currentProperties.rows ?? 24)
        : Math.max(1, Math.floor(rect.height / layout.cellHeight));
      const signature = `${columns}x${rows}`;
      if (lastRequestedGridRef.current !== signature) {
        lastRequestedGridRef.current = signature;
        void surfacePorts.session.resize(terminalId, rows, columns).catch((error) => {
          logger.error("rust-vt", "resize", error);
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
      observer.disconnect();
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
      }
    };
  }, [
    properties.cols,
    properties.fontFamily,
    properties.fontSize,
    properties.letterSpacing,
    properties.lineHeight,
    properties.rows,
    properties.sizingMode,
    scheduleDraw,
    surfacePorts.session,
    terminalId,
  ]);

  useEffect(() => {
    gutterSignatureRef.current = "";
    scheduleDraw();
  }, [bookmarks, currentTheme, properties, scheduleDraw]);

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
      if (action) {
        event.preventDefault();
        return;
      }

      const data = encodeKey(event.nativeEvent, frameRef.current?.modeBits ?? 0);
      if (!data) return;
      event.preventDefault();
      writeInput(data);
    },
    [copyCurrentSelection, pasteFromClipboard, selectAll, surfacePorts.keyboard, writeInput],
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
    (event: ReactClipboardEvent<HTMLTextAreaElement>) => {
      const text = event.clipboardData.getData("text/plain");
      if (!text) return;
      event.preventDefault();
      requestPaste(text);
    },
    [requestPaste],
  );

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const lines = properties.mouseWheelScrollLines ?? 3;
      const delta = event.deltaY < 0 ? lines : -lines;
      void surfacePorts.vt?.scroll(terminalId, delta).catch((error) => {
        logger.error("rust-vt", "scroll", error);
      });
    },
    [properties.mouseWheelScrollLines, surfacePorts.vt, terminalId],
  );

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
    },
    [surfacePorts.session, terminalId],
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

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const point = getSelectionPoint(event.clientX, event.clientY);
      if (!point) return;
      isSelectAllRef.current = false;
      selectionRef.current = { anchor: point, focus: point };
      isSelectingRef.current = true;
      selectionMovedRef.current = false;
      selectionPointerIdRef.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      scheduleDraw();
    },
    [getSelectionPoint, scheduleDraw],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const selection = selectionRef.current;
      if (
        !isSelectingRef.current ||
        !selection ||
        selectionPointerIdRef.current !== event.pointerId
      ) {
        return;
      }
      const point = getSelectionPoint(event.clientX, event.clientY);
      if (!point) return;
      if (point.row !== selection.focus.row || point.column !== selection.focus.column) {
        selectionMovedRef.current = true;
      }
      selectionRef.current = { anchor: selection.anchor, focus: point };
      scheduleDraw();
    },
    [getSelectionPoint, scheduleDraw],
  );

  const finishPointerSelection = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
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
    [copyCurrentSelection, scheduleDraw],
  );

  const cancelPointerSelection = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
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
    [scheduleDraw],
  );

  const handleConfirmPaste = useCallback(
    (text: string) => {
      setPendingPasteText(null);
      const bracketedPasteMode =
        ((frameRef.current?.modeBits ?? 0) & VT_MODE_BRACKETED_PASTE) !== 0;
      enqueuePaste(text, bracketedPasteMode);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    },
    [enqueuePaste],
  );

  const handleCancelPaste = useCallback(() => {
    setPendingPasteText(null);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  return (
    <div
      className={`terminal-host${gutterVisible ? "" : " terminal-host--no-gutter"} rust-vt-terminal`}
      onMouseDown={(event) => {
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
