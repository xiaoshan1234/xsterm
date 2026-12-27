/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../../models";
import type { DirectoryLoader } from "../contracts";
import { FileBrowserPanel } from "./FileBrowserPanel";

afterEach(cleanup);

describe("FileBrowserPanel", () => {
  it("selects a folder on single click and opens it on double click", async () => {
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

    const bookmarkBar = screen.getByRole("region", { name: "Folder bookmarks" });
    const resizer = within(bookmarkBar).getByRole("separator", {
      name: "Resize folder bookmarks",
    });
    fireEvent.mouseDown(resizer, { clientY: 200 });
    fireEvent.mouseMove(document, { clientY: 160 });
    fireEvent.mouseUp(document, { clientY: 160 });
    expect(bookmarkBar.style.height).toBe("220px");

    const folder = screen.getByRole("button", { name: "src" });
    fireEvent.click(folder);
    expect(loadDirectory).toHaveBeenCalledTimes(1);
    expect(folder.classList.contains("file-browser-row--selected")).toBe(true);

    fireEvent.doubleClick(folder);

    expect(await screen.findByText("main.ts")).toBeTruthy();
    expect(screen.getByText("2.0 KB")).toBeTruthy();
    expect(loadDirectory).toHaveBeenLastCalledWith(terminalId, "C:\\work\\src");

    fireEvent.doubleClick(screen.getByText("main.ts"));
    expect(onOpenFile).toHaveBeenCalledWith("C:\\work\\src\\main.ts");
  });

  it("supports path copy and bookmark-target copy and move actions", async () => {
    const terminalId = createTerminalId(9);
    const onCopyPath = vi.fn(async () => undefined);
    const onTransferPath = vi.fn(async () => undefined);
    const loadDirectory = vi.fn<DirectoryLoader>(async (_terminalId, path) => {
      if (path === "/remote/project") {
        return {
          path,
          parentPath: "/remote",
          protocol: "sftp",
          entries: [],
          isTruncated: false,
        };
      }
      return {
        path: "/remote",
        parentPath: "/",
        protocol: "sftp",
        entries: [
          { name: "project", path: "/remote/project", isDirectory: true },
          { name: "readme.md", path: "/remote/readme.md", isDirectory: false, size: 12 },
        ],
        isTruncated: false,
      };
    });

    render(
      <FileBrowserPanel
        terminalId={terminalId}
        bookmarkScopeId="ssh-mac"
        loadDirectory={loadDirectory}
        onCopyPath={onCopyPath}
        onTransferPath={onTransferPath}
      />,
    );

    const folder = await screen.findByRole("button", { name: "project" });
    fireEvent.contextMenu(folder);
    fireEvent.click(screen.getByRole("button", { name: "Add folder to bookmarks" }));
    const bookmarkBar = screen.getByRole("region", { name: "Folder bookmarks" });
    expect(
      within(bookmarkBar).getByRole("button", { name: /project\/remote\/project/ }),
    ).toBeTruthy();

    const file = screen.getByRole("button", { name: /readme\.md/ });
    fireEvent.contextMenu(file);
    fireEvent.click(screen.getByRole("button", { name: "Copy path" }));
    expect(onCopyPath).toHaveBeenCalledWith("/remote/readme.md");

    fireEvent.contextMenu(file);
    expect(screen.getByRole("button", { name: "Move to..." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy to..." }));
    const copySelect = screen.getByRole("combobox", { name: "Destination folder" });
    expect((copySelect as HTMLSelectElement).value).toBe("/remote/project");
    expect(screen.getByRole("option", { name: "/remote/project" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Other..." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() =>
      expect(onTransferPath).toHaveBeenCalledWith(
        terminalId,
        "/remote/readme.md",
        "/remote/project",
        "copy",
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("combobox", { name: "Destination folder" })).toBeNull(),
    );

    fireEvent.contextMenu(screen.getByRole("button", { name: /readme\.md/ }));
    fireEvent.click(screen.getByRole("button", { name: "Move to..." }));
    const moveSelect = screen.getByRole("combobox", { name: "Destination folder" });
    const otherOption = screen.getByRole("option", { name: "Other..." });
    fireEvent.change(moveSelect, { target: { value: otherOption.getAttribute("value")! } });
    fireEvent.change(screen.getByRole("textbox", { name: "Other destination folder" }), {
      target: { value: "/remote/archive" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    await waitFor(() =>
      expect(onTransferPath).toHaveBeenCalledWith(
        terminalId,
        "/remote/readme.md",
        "/remote/archive",
        "move",
      ),
    );

    fireEvent.click(within(bookmarkBar).getByRole("button", { name: /project\/remote\/project/ }));
    await waitFor(() => expect(loadDirectory).toHaveBeenCalledWith(terminalId, "/remote/project"));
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
