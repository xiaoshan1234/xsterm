import { useEffect, useRef, type RefObject } from "react";
import { Terminal as XTerm, type ITerminalOptions } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { type TerminalTheme } from "../../../shared/theme/theme";

export type XTermCustomKeyEventHandler = (event: KeyboardEvent) => boolean;

export function themeToXtermTheme(theme: TerminalTheme) {
  return {
    foreground: theme.foreground,
    background: theme.background,
    cursor: theme.cursor,
    black: theme.black,
    red: theme.red,
    green: theme.green,
    yellow: theme.yellow,
    blue: theme.blue,
    magenta: theme.magenta,
    cyan: theme.cyan,
    white: theme.white,
    brightBlack: theme.brightBlack,
    brightRed: theme.brightRed,
    brightGreen: theme.brightGreen,
    brightYellow: theme.brightYellow,
    brightBlue: theme.brightBlue,
    brightMagenta: theme.brightMagenta,
    brightCyan: theme.brightCyan,
    brightWhite: theme.brightWhite,
  };
}

export interface UseXtermResult {
  termRef: RefObject<XTerm | null>;
  fitAddonRef: RefObject<FitAddon | null>;
}

// Keys we forward to xterm.options.set(); theme is handled separately.
// xterm-unsupported fields (lineTimestamp, reverseVideo, mouseWheelScrollLines,
// syncRemoteTitle, backspaceSends, deleteSends, lineFeedMode,
// cursorKeyMode, keypadMode, modifyOtherKeysFormat, altSendsEscape,
// wordSeparatorChars, altScreenWordSeparatorChars, clipboardRead, clipboardWrite,
// logging, sizingMode, cols, rows) are intentionally kept in config but NOT applied
// (avoid xterm throw). sizingMode and cols/rows are processed by useTerminalResize.
const SETTABLE_KEYS = [
  "fontSize",
  "fontFamily",
  "cursorBlink",
  "cursorStyle",
  "cursorWidth",
  "scrollback",
  "lineHeight",
  "letterSpacing",
  "autoWrap",
] as const;

// Map spec field names to xterm.js option names where they differ.
const XTERM_OPTION_MAP: Record<string, string> = {
  autoWrap: "convertEol",
};

export function useXterm(
  containerRef: RefObject<HTMLDivElement | null>,
  theme: TerminalTheme,
  options: ITerminalOptions,
  customKeyEventHandlerRef?: RefObject<XTermCustomKeyEventHandler>,
): UseXtermResult {
  const termRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const optionsRef = useRef(options);
  const themeRef = useRef(theme);
  const {
    fontSize,
    fontFamily,
    cursorBlink,
    cursorStyle,
    cursorWidth,
    scrollback,
    lineHeight,
    letterSpacing,
  } = options;
  const autoWrap = (options as Record<string, unknown>).autoWrap;

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  // Create the xterm instance on the DOM element pointed to by `containerRef`.
  // Each Terminal component owns its own xterm instance, exposed via refs to
  // callers. FitAddon is loaded alongside xterm so the terminal auto-resizes
  // to the container. `dispose()` is called on unmount and refs are reset to
  // null to avoid leaking the terminal across re-mounts.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const xterm = new XTerm({
      ...optionsRef.current,
      theme: themeToXtermTheme(themeRef.current),
    });
    const fitAddon = new FitAddon();
    xterm.loadAddon(fitAddon);

    xterm.open(container);
    xterm.attachCustomKeyEventHandler((event) => customKeyEventHandlerRef?.current(event) ?? true);

    termRef.current = xterm;
    fitAddonRef.current = fitAddon;

    return () => {
      xterm.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    };
  }, [containerRef, customKeyEventHandlerRef]);

  // Sync the xterm instance's theme configuration when the theme prop changes.
  useEffect(() => {
    const xterm = termRef.current;
    if (!xterm) return;
    xterm.options.theme = themeToXtermTheme(theme);
  }, [theme]);

  // Sync the xterm instance's hot-reloadable display options when any of the
  // settable option keys change.
  useEffect(() => {
    const xterm = termRef.current;
    if (!xterm) return;
    const settableValues: Record<string, unknown> = {
      fontSize,
      fontFamily,
      cursorBlink,
      cursorStyle,
      cursorWidth,
      scrollback,
      lineHeight,
      letterSpacing,
      autoWrap,
    };
    for (const key of SETTABLE_KEYS) {
      const value = settableValues[key];
      if (value !== undefined) {
        const xtermKey = XTERM_OPTION_MAP[key] ?? key;
        (xterm.options as Record<string, unknown>)[xtermKey] = value;
      }
    }
    xterm.refresh(0, xterm.rows - 1);
  }, [
    autoWrap,
    cursorBlink,
    cursorStyle,
    cursorWidth,
    fontFamily,
    fontSize,
    letterSpacing,
    lineHeight,
    scrollback,
  ]);

  return { termRef, fitAddonRef };
}
