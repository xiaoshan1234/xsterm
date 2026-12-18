/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../../models";
import type { DirectoryLoader } from "../contracts";
import { FileBrowserPanel } from "./FileBrowserPanel";

afterEach(cleanup);

describe("FileBrowserPanel", () => {
  it("shows the active local path and opens a folder", async () => {
    const terminalId = createTerminalId(7);
    const onOpenFile = vi.fn(async () => undefined);
    const loadDirectory = vi.fn<DirectoryLoader>(async (_terminalId, path) => {
      if (path === "C:\\work\\src") {
        return {
          path,
          parentPath: "C:\\work",
          protocol: "local",
          entries: [
            {
              name: "main.ts",
              path: "C:\\work\\src\\main.ts",
              isDirectory: false,
              size: 2048,
            },
          ],
          isTruncated: false,
        };
      }
      return {
        path: "C:\\work",
        parentPath: "C:\\",
        protocol: "local",
        entries: [
          {
            name: "src",
            path: "C:\\work\\src",
            isDirectory: true,
          },
        ],
        isTruncated: false,
      };
    });

    render(
      <FileBrowserPanel
        terminalId={terminalId}
        loadDirectory={loadDirectory}
        onOpenFile={onOpenFile}
      />,
    );

    expect(await screen.findByRole("button", { name: "src" })).toBeTruthy();
    expect(screen.getByText("LOCAL")).toBeTruthy();
    expect((screen.getByLabelText("Directory path") as HTMLInputElement).value).toBe("C:\\work");

    fireEvent.click(screen.getByRole("button", { name: "src" }));

    expect(await screen.findByText("main.ts")).toBeTruthy();
    expect(screen.getByText("2.0 KB")).toBeTruthy();
    expect(loadDirectory).toHaveBeenLastCalledWith(terminalId, "C:\\work\\src");

    fireEvent.doubleClick(screen.getByText("main.ts"));
    expect(onOpenFile).toHaveBeenCalledWith("C:\\work\\src\\main.ts");
  });

  it("labels remote listings as SFTP and exposes failures", async () => {
    const terminalId = createTerminalId(8);
    const loadDirectory = vi.fn<DirectoryLoader>(async () => ({
      path: "/home/deploy",
      parentPath: "/home",
      protocol: "sftp",
      entries: [],
      isTruncated: false,
    }));

    render(<FileBrowserPanel terminalId={terminalId} loadDirectory={loadDirectory} />);

    expect(await screen.findByText("SFTP")).toBeTruthy();
    expect(screen.getByText("This directory is empty.")).toBeTruthy();

    loadDirectory.mockRejectedValueOnce("SFTP subsystem is unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Refresh directory" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("SFTP subsystem is unavailable"),
    );
  });
});
