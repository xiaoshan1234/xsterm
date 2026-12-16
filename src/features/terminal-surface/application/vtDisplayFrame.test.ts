import { describe, expect, it } from "vitest";
import {
  decodeVtDisplayFrame,
  VT_CELL_BOLD,
  VT_MODE_ALT_SCREEN,
  VT_MODE_APP_CURSOR,
} from "./vtDisplayFrame";

function encodeFrame(): ArrayBuffer {
  const columns = 2;
  const rows = 1;
  const headerBytes = 40;
  const cellBytes = 14;
  const buffer = new ArrayBuffer(headerBytes + columns * rows * cellBytes);
  const view = new DataView(buffer);

  view.setUint32(0, 0x31545658, true);
  view.setUint16(4, 1, true);
  view.setUint16(6, columns, true);
  view.setUint16(8, rows, true);
  view.setUint16(10, 1, true);
  view.setUint16(12, 0, true);
  view.setUint32(14, VT_MODE_ALT_SCREEN | VT_MODE_APP_CURSOR, true);
  view.setUint32(18, 7, true);
  view.setUint32(22, 42, true);
  view.setUint8(26, 1);
  view.setUint8(27, 2);
  view.setBigUint64(28, 99n, true);

  view.setUint32(headerBytes, "A".codePointAt(0) ?? 0, true);
  view.setUint32(headerBytes + 4, 0x03011234, true);
  view.setUint32(headerBytes + 8, 0x01000007, true);
  view.setUint16(headerBytes + 12, VT_CELL_BOLD, true);

  const secondOffset = headerBytes + cellBytes;
  view.setUint32(secondOffset, "你".codePointAt(0) ?? 0, true);
  view.setUint32(secondOffset + 4, 0x01000100, true);
  view.setUint32(secondOffset + 8, 0x0200000f, true);

  return buffer;
}

describe("decodeVtDisplayFrame", () => {
  it("decodes terminal metadata and cells", () => {
    const frame = decodeVtDisplayFrame(encodeFrame());

    expect(frame).toMatchObject({
      revision: 99,
      columns: 2,
      rows: 1,
      cursorColumn: 1,
      cursorRow: 0,
      cursorVisible: true,
      cursorShape: 2,
      displayOffset: 7,
      historySize: 42,
    });
    expect(frame.modeBits & VT_MODE_ALT_SCREEN).toBe(VT_MODE_ALT_SCREEN);
    expect(frame.modeBits & VT_MODE_APP_CURSOR).toBe(VT_MODE_APP_CURSOR);
    expect(frame.cells[0]).toEqual({
      text: "A",
      foreground: 0x03011234,
      background: 0x01000007,
      flags: VT_CELL_BOLD,
    });
    expect(frame.cells[1]?.text).toBe("你");
  });

  it("rejects malformed frames", () => {
    expect(() => decodeVtDisplayFrame(new ArrayBuffer(12))).toThrow(/header/);
    const frame = encodeFrame();
    new DataView(frame).setUint32(0, 0, true);
    expect(() => decodeVtDisplayFrame(frame)).toThrow(/magic/);
  });
});
