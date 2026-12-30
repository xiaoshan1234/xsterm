import { describe, expect, it } from "vitest";
import {
  VT_MODE_MOUSE_MOTION,
  VT_MODE_MOUSE_REPORT_CLICK,
  VT_MODE_SGR_MOUSE,
} from "../application/vtDisplayFrame";
import {
  encodeTerminalMouseInput,
  encodeTerminalWheelMouseInput,
  filterTerminalInput,
} from "./terminalInput";

describe("filterTerminalInput", () => {
  it("preserves xterm device-attributes replies for non-tmux terminals", () => {
    expect(filterTerminalInput("local", "\x1b[?1;2c")).toBe("\x1b[?1;2c");
    expect(filterTerminalInput("ssh", "\x1b[?1;2c")).toBe("\x1b[?1;2c");
  });

  it("removes the device-attributes reply generated for a tmux pane", () => {
    expect(filterTerminalInput("tmux-pane", "\x1b[?1;2c")).toBe("");
  });

  it("keeps ordinary input combined with a device-attributes reply", () => {
    expect(filterTerminalInput("tmux-pane", "a\x1b[?1;2cb")).toBe("ab");
  });
});

describe("encodeTerminalMouseInput", () => {
  it("encodes SGR button press and release events", () => {
    expect(
      encodeTerminalMouseInput({
        action: "press",
        button: "left",
        column: 2,
        row: 4,
        modeBits: VT_MODE_MOUSE_MOTION | VT_MODE_SGR_MOUSE,
      }),
    ).toBe("\x1b[<0;3;5M");
    expect(
      encodeTerminalMouseInput({
        action: "release",
        button: "left",
        column: 2,
        row: 4,
        modeBits: VT_MODE_MOUSE_MOTION | VT_MODE_SGR_MOUSE,
      }),
    ).toBe("\x1b[<0;3;5m");
  });

  it("encodes right and middle buttons", () => {
    const modeBits = VT_MODE_MOUSE_REPORT_CLICK | VT_MODE_SGR_MOUSE;
    expect(
      encodeTerminalMouseInput({
        action: "press",
        button: "middle",
        column: 0,
        row: 0,
        modeBits,
      }),
    ).toBe("\x1b[<1;1;1M");
    expect(
      encodeTerminalMouseInput({
        action: "press",
        button: "right",
        column: 0,
        row: 0,
        modeBits,
      }),
    ).toBe("\x1b[<2;1;1M");
  });

  it("encodes drag and plain pointer motion", () => {
    const modeBits = VT_MODE_MOUSE_MOTION | VT_MODE_SGR_MOUSE;
    expect(
      encodeTerminalMouseInput({
        action: "motion",
        button: "left",
        column: 1,
        row: 1,
        modeBits,
      }),
    ).toBe("\x1b[<32;2;2M");
    expect(
      encodeTerminalMouseInput({
        action: "motion",
        column: 1,
        row: 1,
        modeBits,
      }),
    ).toBe("\x1b[<35;2;2M");
  });

  it("uses the legacy release button encoding without SGR", () => {
    const encoded = encodeTerminalMouseInput({
      action: "release",
      button: "left",
      column: 0,
      row: 0,
      modeBits: VT_MODE_MOUSE_REPORT_CLICK,
    });

    expect(encoded?.slice(0, 3)).toBe("\x1b[M");
    expect(
      Array.from(encoded ?? "")
        .slice(3)
        .map((character) => character.charCodeAt(0)),
    ).toEqual([35, 33, 33]);
  });
});

describe("encodeTerminalWheelMouseInput", () => {
  it("leaves wheel scrolling to the terminal when mouse reporting is disabled", () => {
    expect(
      encodeTerminalWheelMouseInput({
        direction: "up",
        column: 4,
        row: 2,
        modeBits: 0,
      }),
    ).toBeNull();
  });

  it("encodes SGR wheel reports with one-based cell coordinates", () => {
    expect(
      encodeTerminalWheelMouseInput({
        direction: "down",
        column: 11,
        row: 6,
        modeBits: VT_MODE_MOUSE_MOTION | VT_MODE_SGR_MOUSE,
      }),
    ).toBe("\x1b[<65;12;7M");
  });

  it("includes mouse wheel modifier bits", () => {
    expect(
      encodeTerminalWheelMouseInput({
        direction: "up",
        column: 0,
        row: 0,
        modeBits: VT_MODE_MOUSE_REPORT_CLICK | VT_MODE_SGR_MOUSE,
        isShiftKey: true,
        isAltKey: true,
        isControlKey: true,
      }),
    ).toBe("\x1b[<92;1;1M");
  });

  it("falls back to legacy X10 wheel encoding when SGR is unavailable", () => {
    const encoded = encodeTerminalWheelMouseInput({
      direction: "up",
      column: 4,
      row: 2,
      modeBits: VT_MODE_MOUSE_REPORT_CLICK,
    });

    expect(encoded?.slice(0, 3)).toBe("\x1b[M");
    expect(
      Array.from(encoded ?? "")
        .slice(3)
        .map((character) => character.charCodeAt(0)),
    ).toEqual([96, 37, 35]);
  });
});
