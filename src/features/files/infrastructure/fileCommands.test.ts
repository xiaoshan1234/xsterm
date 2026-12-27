import { describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../../models";
import { createFileCommandClient } from "./fileCommands";

describe("file command client", () => {
  it("invokes copy and move requests with the terminal and destination paths", async () => {
    const invokeFunction = vi.fn(async () => undefined);
    const client = createFileCommandClient(
      invokeFunction as unknown as NonNullable<Parameters<typeof createFileCommandClient>[0]>,
    );
    const terminalId = createTerminalId(12);

    await client.transferSessionPath(terminalId, "/Users/me/source", "/Users/me/bookmarks", "move");

    expect(invokeFunction).toHaveBeenCalledWith("transfer_session_path", {
      terminalId,
      sourcePath: "/Users/me/source",
      destinationDirectory: "/Users/me/bookmarks",
      mode: "move",
    });
  });
});
