import { describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../../models";
import { createFileOpeningCommandClient } from "./fileOpeningCommands";

describe("fileOpeningCommands", () => {
  it("passes the configured program only when one is selected", async () => {
    const invokeMock = vi.fn(
      async (_command: string, _args?: Record<string, unknown>) => undefined,
    );
    const invoke = <Value>(command: string, args?: Record<string, unknown>): Promise<Value> =>
      invokeMock(command, args) as Promise<Value>;
    const client = createFileOpeningCommandClient(invoke);
    const terminalId = createTerminalId(4);

    await client.openSessionFile(terminalId, "C:\\work\\notes.txt", undefined);
    expect(invokeMock).toHaveBeenLastCalledWith("open_session_file", {
      terminalId,
      path: "C:\\work\\notes.txt",
    });

    await client.openSessionFile(terminalId, "C:\\work\\notes.txt", "C:\\Apps\\editor.exe");
    expect(invokeMock).toHaveBeenLastCalledWith("open_session_file", {
      terminalId,
      path: "C:\\work\\notes.txt",
      program: "C:\\Apps\\editor.exe",
    });
  });
});
