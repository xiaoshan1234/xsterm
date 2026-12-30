import { describe, expect, it } from "vitest";
import {
  calculateTerminalScrollbarLayout,
  getDisplayOffsetForScrollbarThumbTop,
} from "./terminalScrollbar";

describe("terminal scrollbar positioning", () => {
  it("is absent when the terminal has no scrollback", () => {
    expect(
      calculateTerminalScrollbarLayout({
        rows: 24,
        historySize: 0,
        displayOffset: 0,
        trackHeight: 600,
      }),
    ).toBeNull();
  });

  it("places the thumb at the bottom while following live output", () => {
    expect(
      calculateTerminalScrollbarLayout({
        rows: 24,
        historySize: 76,
        displayOffset: 0,
        trackHeight: 600,
      }),
    ).toEqual({
      thumbHeight: 144,
      thumbTop: 456,
      maximumThumbTop: 456,
      historySize: 76,
      displayOffset: 0,
    });
  });

  it("places a fully scrolled viewport at the top", () => {
    const layout = calculateTerminalScrollbarLayout({
      rows: 24,
      historySize: 76,
      displayOffset: 76,
      trackHeight: 600,
    });

    expect(layout?.thumbTop).toBe(0);
  });

  it("keeps a usable minimum thumb for deep scrollback", () => {
    const layout = calculateTerminalScrollbarLayout({
      rows: 24,
      historySize: 20_000,
      displayOffset: 10_000,
      trackHeight: 600,
      minimumThumbHeight: 32,
    });

    expect(layout?.thumbHeight).toBe(32);
    expect(layout?.thumbTop).toBe(284);
  });

  it("maps thumb positions back to Alacritty display offsets", () => {
    const layout = calculateTerminalScrollbarLayout({
      rows: 24,
      historySize: 76,
      displayOffset: 0,
      trackHeight: 600,
    });
    if (!layout) throw new Error("scrollback layout must be available");

    expect(getDisplayOffsetForScrollbarThumbTop(0, layout)).toBe(76);
    expect(getDisplayOffsetForScrollbarThumbTop(layout.maximumThumbTop, layout)).toBe(0);
  });
});
