import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  forwardRef,
  useImperativeHandle,
} from "react";
import type { Terminal as XTerm } from "@xterm/xterm";
import type { TerminalId } from "../../../models";
import { useTheme } from "../../../shared/theme/ThemeContext";
import type { TerminalBookmark, TerminalProperties } from "../../../features/terminal";
import { frontendLogger as logger } from "../../../infra";
import { useXterm, type XTermCustomKeyEventHandler } from "./useXterm";
import { useTauriTerminalOutput } from "./useTauriTerminalOutput";
import { useTerminalResize } from "./useTerminalResize";
import { useTerminalGutter } from "./useTerminalGutter";
import { scrollToBookmarkLine } from "./bookmarkScroll";
import { usePasteBatcher } from "./usePasteBatcher";
import { filterTerminalInput } from "./terminalInput";
import { buildHistoryInputReplacement } from "./historyInputCompletion";
import { countLines } from "./textTransform";
import { refreshTui } from "./refreshTui";
import {
  collectTerminalSearchMatches,
  type TerminalSearchMatch,
  type TerminalSearchResult,
} from "./terminalSearch";
import { PasteConfirmDialog } from "./PasteConfirmDialog";
import RustVtTerminal from "./RustVtTerminal";
import { useTerminalSurfacePorts } from "../state/TerminalSurfacePortsContext";
import { useTerminalViewport } from "../state/TerminalViewportContext";
import { chordFromKeyboardEvent } from "../../../shared/keyboard";
import { useCommandHistoryCapture } from "./useCommandHistoryCapture";
import "@xterm/xterm/css/xterm.css";
import "./Terminal.css";

// Props:
// - terminalId: Tauri terminal handle; all terminal operations (write, key) are routed to the backend via this ID
// - kind: terminal type, "local" for local shell, "ssh" for remote connection
// - isActive: whether the current pane is active, determines focus/blur
// - onFocus: triggered when clicked, notifies parent to switch active pane
export interface TerminalProps {
  terminalId: TerminalId;
  // tmux control-mode terminals use the same write/resize/close IPC
  // surface as local; the `kind` prop is informational (e.g. for
  // the `useClipboardImagePaste` branch on the `kind === "ssh"` path).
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

const DEFAULT_XTERM_OPTIONS = {
  fontSize: 14,
  fontFamily: "Menlo, Monaco, 'Courier New', monospace",
  cursorBlink: true,
  screenReaderMode: false,
  scrollback: 20000,
};

const XtermTerminal = forwardRef<TerminalRef, TerminalProps>(function XtermTerminal(
  {
    terminalId,
    kind,
    isActive = true,
    isWindowActive = true,
    isConnected,
    configId: _configId,
    properties,
    bookmarks,
    onFocus,
  },
  ref,
) {
  // containerRef: xterm.js actual DOM mount point; useXterm creates the Terminal instance inside this div
  const containerRef = useRef<HTMLDivElement>(null);
  // hostRef: positioned ancestor the gutter overlay is measured against (see useTerminalGutter)
  const hostRef = useRef<HTMLDivElement>(null);
  const gutterOverlayRef = useRef<HTMLDivElement>(null);
  const { currentTheme } = useTheme();
  const xtermOptions = { ...DEFAULT_XTERM_OPTIONS, ...properties };
  const gutterEnabled = properties.gutterEnabled ?? true;
  // TUI apps (vim / htop / less) switch xterm into its alternate buffer, which
  // owns the full viewport. The gutter has no per-row meaning there, so the
  // reserved left rail is released and restored automatically.
  const [isAlternateBufferActive, setIsAlternateBufferActive] = useState(false);
  const bookmarkLines = useMemo(
    () => (bookmarks ? bookmarks.map((bookmark) => bookmark.line) : []),
    [bookmarks],
  );
  const customKeyEventHandlerRef = useRef<XTermCustomKeyEventHandler>(() => true);
  // useXterm: initializes xterm.js, loads theme and applies xterm options; returns termRef (xterm instance) and fitAddonRef (auto-fit addon)
  const { termRef, fitAddonRef } = useXterm(
    containerRef,
    currentTheme,
    xtermOptions,
    customKeyEventHandlerRef,
  );

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;

    const syncAlternateBuffer = () => {
      setIsAlternateBufferActive(term.buffer.active.type === "alternate");
    };

    const disposables = [
      term.onRender(syncAlternateBuffer),
      term.onScroll(syncAlternateBuffer),
      term.onResize(syncAlternateBuffer),
    ];
    syncAlternateBuffer();

    return () => {
      for (const disposable of disposables) disposable.dispose();
    };
  }, [termRef]);

  const surfacePorts = useTerminalSurfacePorts();
  const keyboardPortsRef = useRef(surfacePorts.keyboard);
  const {
    write: writeTerminal,
    getEffectiveLocalEcho,
    reconnect: reconnectSession,
    uploadImage: uploadImageToSshTerminal,
    toggleBookmark: toggleBookmarkSession,
    clearBookmarks: clearBookmarksSession,
  } = surfacePorts.session;
  const { clipboard } = surfacePorts;
  const { syncCompletedInput } = useCommandHistoryCapture({
    termRef,
    terminalId,
    isActive,
    isConnected,
    recordCommand: surfacePorts.history.recordCommand,
    reportCommandInput: surfacePorts.history.reportCommandInput,
  });
  const { register: registerViewport, reportAlternateScreen } = useTerminalViewport();
  const searchStateRef = useRef<{
    query: string;
    activeIndex: number;
    matches: TerminalSearchMatch[];
  } | null>(null);
  const suppressSearchSelectionCopyRef = useRef(false);

  useEffect(() => {
    reportAlternateScreen(terminalId, isAlternateBufferActive);
  }, [isAlternateBufferActive, reportAlternateScreen, terminalId]);

  const clearSearch = useCallback(() => {
    searchStateRef.current = null;
    const term = termRef.current;
    if (!term) return;
    suppressSearchSelectionCopyRef.current = true;
    term.clearSelection();
    queueMicrotask(() => {
      suppressSearchSelectionCopyRef.current = false;
    });
  }, [termRef]);

  const revealSearchMatch = useCallback(
    (
      term: XTerm,
      query: string,
      matches: TerminalSearchMatch[],
      activeIndex: number,
    ): TerminalSearchResult => {
      const match = matches[activeIndex];
      searchStateRef.current = { query, activeIndex, matches };
      suppressSearchSelectionCopyRef.current = true;
      term.scrollToLine(match.line);
      term.select(match.column, match.line, match.length);
      queueMicrotask(() => {
        suppressSearchSelectionCopyRef.current = false;
      });

      return { activeIndex, total: matches.length, matches };
    },
    [],
  );

  const search = useCallback(
    (query: string, direction: 1 | -1 | 0): TerminalSearchResult => {
      const term = termRef.current;
      if (!term || !query || term.buffer.active.type === "alternate") {
        clearSearch();
        return { activeIndex: -1, total: 0, matches: [] };
      }

      const previous = searchStateRef.current;
      const matches = collectTerminalSearchMatches(term, query);
      if (matches.length === 0) {
        searchStateRef.current = { query, activeIndex: -1, matches };
        term.clearSelection();
        return { activeIndex: -1, total: 0, matches: [] };
      }

      let activeIndex: number;
      if (previous?.query === query && previous.activeIndex >= 0 && direction !== 0) {
        activeIndex = (previous.activeIndex + direction + matches.length) % matches.length;
      } else {
        const topLine = term.buffer.active.viewportY;
        const nextMatch = matches.findIndex((match) => match.line >= topLine);
        activeIndex = nextMatch >= 0 ? nextMatch : direction < 0 ? matches.length - 1 : 0;
      }

      return revealSearchMatch(term, query, matches, activeIndex);
    },
    [clearSearch, revealSearchMatch, termRef],
  );

  const selectSearchResult = useCallback(
    (index: number): TerminalSearchResult => {
      const term = termRef.current;
      const searchState = searchStateRef.current;
      if (!term || !searchState || term.buffer.active.type === "alternate") {
        return { activeIndex: -1, total: 0, matches: [] };
      }

      if (index < 0 || index >= searchState.matches.length) {
        return {
          activeIndex: searchState.activeIndex,
          total: searchState.matches.length,
          matches: searchState.matches,
        };
      }

      return revealSearchMatch(term, searchState.query, searchState.matches, index);
    },
    [revealSearchMatch, termRef],
  );

  const localEchoEnabled = getEffectiveLocalEcho(terminalId);
  const handleGutterLineClick = useCallback(
    (line: number) => {
      const text = termRef.current?.buffer.active.getLine(line)?.translateToString(true) ?? "";
      toggleBookmarkSession(terminalId, line, text);
    },
    [terminalId, termRef, toggleBookmarkSession],
  );

  const toggleBookmarkAtCursor = useCallback(() => {
    const term = termRef.current;
    if (!term) return;
    const buffer = term.buffer.active;
    const line = buffer.baseY + buffer.cursorY;
    const text = buffer.getLine(line)?.translateToString(true) ?? "";
    toggleBookmarkSession(terminalId, line, text);
  }, [terminalId, termRef, toggleBookmarkSession]);

  const jumpBookmark = useCallback(
    (direction: 1 | -1) => {
      const term = termRef.current;
      if (!term || !bookmarks || bookmarks.length === 0) return;
      const top = term.buffer.active.viewportY;
      const sorted = [...bookmarks].sort((a, b) => a.line - b.line);
      let target = direction === 1 ? sorted[0] : sorted[sorted.length - 1];
      if (direction === 1) {
        target = sorted.find((bookmark) => bookmark.line > top) ?? sorted[0];
      } else {
        for (let index = sorted.length - 1; index >= 0; index--) {
          if (sorted[index].line < top) {
            target = sorted[index];
            break;
          }
        }
      }
      scrollToBookmarkLine(term, target);
    },
    [bookmarks, termRef],
  );

  const bookmarkActionsRef = useRef({ toggle: toggleBookmarkAtCursor, jump: jumpBookmark });
  useEffect(() => {
    bookmarkActionsRef.current = { toggle: toggleBookmarkAtCursor, jump: jumpBookmark };
  }, [jumpBookmark, toggleBookmarkAtCursor]);

  const localEchoEnabledRef = useRef(localEchoEnabled);
  const isFocusedRef = useRef(isActive);
  const isConnectedRef = useRef(isConnected);
  const isReconnectingRef = useRef(false);
  const reconnectSessionRef = useRef(reconnectSession);

  useEffect(() => {
    isFocusedRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    localEchoEnabledRef.current = localEchoEnabled;
  }, [localEchoEnabled]);

  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);

  useEffect(() => {
    reconnectSessionRef.current = reconnectSession;
  }, [reconnectSession]);

  const writeTerminalRef = useRef(writeTerminal);

  useEffect(() => {
    writeTerminalRef.current = writeTerminal;
  }, [writeTerminal]);

  useEffect(() => {
    keyboardPortsRef.current = surfacePorts.keyboard;
  }, [surfacePorts.keyboard]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    return registerViewport(terminalId, {
      getTopLine: () => term.buffer.active.viewportY,
      scrollToLine: (line) => term.scrollToLine(line),
      scrollToBookmark: (target) => scrollToBookmarkLine(term, target),
      search,
      selectSearchResult,
      clearSearch,
      replaceInput: (currentText, command) => {
        if (!isConnectedRef.current) return false;
        const replacement = filterTerminalInput(
          kind,
          buildHistoryInputReplacement(currentText, command),
        );
        if (!replacement) return false;
        syncCompletedInput(command);
        if (localEchoEnabledRef.current) {
          term.write(replacement);
        }
        writeTerminalRef.current(terminalId, replacement).catch((err) => {
          logger.error("terminal", "writeTerminal:historyCompletion", err);
        });
        requestAnimationFrame(() => {
          if (isFocusedRef.current) {
            term.focus();
          }
        });
        return true;
      },
    });
  }, [
    clearSearch,
    kind,
    registerViewport,
    search,
    selectSearchResult,
    syncCompletedInput,
    terminalId,
    termRef,
  ]);

  // Perf 010: paste chunking + confirmation. The batcher owns rAF pacing so
  // a single paste doesn't hold the TerminalManager mutex across one giant
  // write_all; the dialog gives the user a chance to scrub line endings
  // and tabs before any bytes reach the PTY.
  // Bracketed-paste wrap (Perf 011 follow-up): xterm.js tracks DEC mode 2004
  // automatically via `terminal.modes.bracketedPasteMode`; we read it here
  // so vim/fzf/etc. receive the ESC[200~ / ESC[201~ markers when supported.
  const { enqueuePaste } = usePasteBatcher(terminalId);
  const [pendingPasteText, setPendingPasteText] = useState<string | null>(null);

  const readBracketedPasteMode = useCallback((): boolean => {
    return termRef.current?.modes.bracketedPasteMode === true;
  }, [termRef]);

  // Threshold for showing the dialog (matches oxideterm):
  // any paste containing a newline that spans more than 1 line OR more than
  // 50 chars is considered risky enough to warrant confirmation. A single-
  // line, short paste (e.g. `ls`, `pwd`, a copied URL) skips the dialog.
  const requestPaste = useCallback(
    (text: string) => {
      if (!isConnectedRef.current) return;
      const hasNewline = text.includes("\n");
      const lineCount = countLines(text).length;
      const isLargePaste = hasNewline && (lineCount > 1 || text.length > 50);
      if (isLargePaste) {
        setPendingPasteText(text);
      } else {
        enqueuePaste(text, readBracketedPasteMode());
      }
    },
    [enqueuePaste, readBracketedPasteMode],
  );

  const restoreTerminalFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (isFocusedRef.current) {
        termRef.current?.focus();
      }
    });
  }, [termRef]);

  const handlePasteConfirm = useCallback(
    (transformedText: string) => {
      setPendingPasteText(null);
      enqueuePaste(transformedText, readBracketedPasteMode());
      restoreTerminalFocus();
    },
    [enqueuePaste, readBracketedPasteMode, restoreTerminalFocus],
  );

  const handlePasteCancel = useCallback(() => {
    setPendingPasteText(null);
    restoreTerminalFocus();
  }, [restoreTerminalFocus]);

  const handlePaste = useCallback(
    async (e: ClipboardEvent) => {
      const target = e.target as Node | null;
      const container = containerRef.current;
      if (!container || !target || !container.contains(target)) return;

      const text = e.clipboardData?.getData("text") || e.clipboardData?.getData("text/plain");

      if (text) {
        e.preventDefault();
        e.stopPropagation();
        requestPaste(text);
        return;
      }

      if (kind !== "ssh" && kind !== "tmux-pane") return;

      // Take over the paste synchronously: discovering an image may await the
      // Tauri clipboard fallback, and preventDefault must run before that.
      e.preventDefault();
      e.stopPropagation();
      const imageItems = await clipboard.readImages(e);
      if (imageItems.length === 0) return;

      for (const file of imageItems) {
        try {
          const buffer = await file.arrayBuffer();
          const bytes = Array.from(new Uint8Array(buffer));
          const remotePath = await uploadImageToSshTerminal(
            terminalId,
            file.name,
            new Uint8Array(bytes),
          );
          writeTerminalRef.current(terminalId, remotePath).catch((err) => {
            logger.error("terminal", "writeTerminal:imagePath", err);
          });
        } catch (err) {
          console.error("[xsterm] Failed to upload pasted image:", err);
        }
      }
    },
    [clipboard, terminalId, kind, requestPaste, uploadImageToSshTerminal],
  );

  customKeyEventHandlerRef.current = (event) => {
    if (event.type !== "keydown") return true;

    const xterm = termRef.current;
    if (!xterm) return true;

    const chord = chordFromKeyboardEvent(event);
    if (keyboardPortsRef.current.shouldBlockAppChord(chord)) {
      return false;
    }

    const terminalAction = keyboardPortsRef.current.resolveTerminalAction(chord);
    if (!terminalAction) return true;

    if (terminalAction === "terminal.copy") {
      const selection = xterm.getSelection();
      if (selection && selection.length > 0) {
        clipboard.writeText(selection).catch((err) => {
          console.error("[xsterm] Failed to copy selection via keyboard:", err);
        });
      }
      return false;
    }

    if (terminalAction === "terminal.paste") {
      event.preventDefault();
      clipboard
        .readText()
        .then((text) => {
          if (text && isConnectedRef.current) {
            requestPaste(text);
          }
        })
        .catch((err) => {
          console.error("[xsterm] Failed to paste text from clipboard:", err);
        });
      return false;
    }

    if (terminalAction === "terminal.selectAll") {
      xterm.selectAll();
      return false;
    }

    if (terminalAction === "terminal.clear") {
      clearBookmarksSession(terminalId);
      xterm.clear();
      return false;
    }

    if (terminalAction === "bookmark.toggle") {
      bookmarkActionsRef.current.toggle();
      return false;
    }

    if (terminalAction === "bookmark.next") {
      bookmarkActionsRef.current.jump(1);
      return false;
    }

    if (terminalAction === "bookmark.prev") {
      bookmarkActionsRef.current.jump(-1);
      return false;
    }

    return true;
  };

  useEffect(() => {
    const xterm = termRef.current;
    if (!xterm) return;

    isReconnectingRef.current = false;
    // When reconnecting, a brand-new PTY/SSH terminal is created, but the xterm instance still retains
    // the old terminal's mode state (e.g., mouse tracking mode). Without resetting these internal
    // states, xterm will still generate mouse event escape sequences on mouse movement and send them
    // to the new PTY, which has not enabled the corresponding mode, treating these sequences as
    // regular characters and displaying garbled output. reset() is equivalent to RIS, clearing the
    // screen and resetting all modes.
    xterm.reset();

    const dataDisposer = xterm.onData((data) => {
      if (!isFocusedRef.current) return;

      if (!isConnectedRef.current) {
        if (data === "\r" && !isReconnectingRef.current) {
          isReconnectingRef.current = true;
          reconnectSessionRef.current(terminalId).finally(() => {
            isReconnectingRef.current = false;
          });
        }
        return;
      }

      const forwardedData = filterTerminalInput(kind, data);
      if (!forwardedData) return;

      if (localEchoEnabledRef.current) {
        xterm.write(forwardedData);
      }
      // Send the keystroke straight to the PTY. There used to be a
      // requestAnimationFrame batch here (Perf 003) that coalesced
      // multiple keystrokes per frame, but it also added a 1-frame
      // (~16 ms) display delay that users perceived as a character
      // showing up only on the *next* keystroke. With the Rust side
      // already coalescing reads into 64 KiB chunks (Perf 005), the
      // JS-side input batching buys nothing and only hurts latency.
      writeTerminalRef.current(terminalId, forwardedData).catch((err) => {
        logger.error("terminal", "writeTerminal:keystroke", err);
      });
    });

    const selectionDisposer = xterm.onSelectionChange(() => {
      if (suppressSearchSelectionCopyRef.current) return;
      const selection = xterm.getSelection();
      if (selection && selection.length > 0) {
        clipboard.writeText(selection).catch((err) => {
          console.error("[xsterm] Failed to copy selection on change:", err);
        });
      }
    });

    return () => {
      dataDisposer.dispose();
      selectionDisposer.dispose();
    };
  }, [clearBookmarksSession, clipboard, kind, requestPaste, terminalId, termRef]);

  useEffect(() => {
    document.addEventListener("paste", handlePaste, true);
    return () => {
      document.removeEventListener("paste", handlePaste, true);
    };
  }, [handlePaste]);

  // useTauriTerminalOutput: subscribes to Tauri backend PTY output stream, writes data to xterm display
  // useTerminalResize: listens for container size changes, calls fitAddon.fit() to make xterm adapt to the new size
  useTauriTerminalOutput(termRef, terminalId);
  useTerminalResize(containerRef, termRef, fitAddonRef, terminalId, properties, isWindowActive);
  const gutterVisible = gutterEnabled && !isAlternateBufferActive;
  useTerminalGutter({
    termRef,
    hostRef,
    overlayRef: gutterOverlayRef,
    terminalId,
    bookmarks: bookmarkLines,
    onLineClick: handleGutterLineClick,
    enabled: gutterVisible,
  });

  useImperativeHandle(
    ref,
    () => ({
      selectAll: () => {
        termRef.current?.selectAll();
      },
      copySelection: async () => {
        const selection = termRef.current?.getSelection();
        if (selection) {
          try {
            await clipboard.writeText(selection);
          } catch (err) {
            console.error("[xsterm] Failed to copy selection to clipboard:", err);
          }
        }
      },
      clear: () => {
        clearBookmarksSession(terminalId);
        termRef.current?.clear();
      },
      refreshTui: async () => {
        const terminal = termRef.current;
        if (!terminal) return;
        await refreshTui(terminal, terminalId, {
          isTmux: surfacePorts.session.isTmuxTerminal(terminalId),
          capturePane: surfacePorts.tmux.capturePane,
          resize: surfacePorts.session.resize,
          isCurrent: () => termRef.current === terminal,
        });
      },
      pasteFromClipboard: async () => {
        try {
          const text = await clipboard.readText();
          if (text && isConnectedRef.current) {
            requestPaste(text);
          }
        } catch (err) {
          console.error("[xsterm] Failed to paste from clipboard:", err);
        }
      },
    }),
    [
      clearBookmarksSession,
      clipboard,
      requestPaste,
      surfacePorts.session,
      surfacePorts.tmux.capturePane,
      termRef,
      terminalId,
    ],
  );

  useEffect(() => {
    const xterm = termRef.current;
    if (!xterm) return;
    if (isActive) {
      xterm.focus();
    } else {
      xterm.blur();
    }
  }, [isActive, termRef]);

  return (
    <div
      ref={hostRef}
      className={`terminal-host${gutterVisible ? "" : " terminal-host--no-gutter"}`}
      onMouseDown={onFocus}
    >
      <div ref={gutterOverlayRef} className="terminal-gutter-overlay" aria-hidden="true" />
      <div ref={containerRef} className="terminal-container" />
      <PasteConfirmDialog
        isOpen={pendingPasteText !== null}
        text={pendingPasteText ?? ""}
        onConfirm={handlePasteConfirm}
        onCancel={handlePasteCancel}
      />
    </div>
  );
});

function isRustVtRendererEnabled(): boolean {
  let configuredMode: string | null = null;
  try {
    configuredMode = window.localStorage.getItem("xsterm.terminalRenderer");
  } catch {
    // Storage can be unavailable during restricted browser startup.
  }
  const mode = configuredMode ?? import.meta.env.VITE_TERMINAL_RENDERER ?? null;
  if (mode === "xterm") return false;
  if (mode === "rust-vt") return true;
  return import.meta.env.DEV && import.meta.env.MODE !== "test";
}

const Terminal = forwardRef<TerminalRef, TerminalProps>(function Terminal(props, ref) {
  return isRustVtRendererEnabled() ? (
    <RustVtTerminal ref={ref} {...props} />
  ) : (
    <XtermTerminal ref={ref} {...props} />
  );
});

export default Terminal;
