/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTerminalId } from "../../../models";
import type { GitTreeLoader } from "../contracts";
import { GitTreePanel } from "./GitTreePanel";

afterEach(cleanup);

describe("GitTreePanel", () => {
  it("shows repository context and expands directories to file changes", async () => {
    const terminalId = createTerminalId(11);
    const onOpenFile = vi.fn(async () => undefined);
    const loadTree = vi.fn<GitTreeLoader>(async () => ({
      repositoryName: "xsterm",
      rootPath: "C:\\work\\xsterm",
      branch: "main",
      files: [
        { path: "src/main.ts", status: "modified" },
        { path: "notes.txt", status: "untracked" },
        { path: "README.md" },
      ],
      isTruncated: false,
    }));

    render(<GitTreePanel terminalId={terminalId} loadTree={loadTree} onOpenFile={onOpenFile} />);

    expect(await screen.findByText("xsterm")).toBeTruthy();
    expect(screen.getByText("main")).toBeTruthy();
    expect(screen.getByText("README.md")).toBeTruthy();
    expect(screen.queryByText("main.ts")).toBeNull();

    fireEvent.click(screen.getByText("src").closest("button")!);

    expect(screen.getByText("main.ts")).toBeTruthy();
    expect(screen.getByText("M").getAttribute("title")).toBe("Modified");
    expect(loadTree).toHaveBeenCalledWith(terminalId);

    fireEvent.doubleClick(screen.getByText("main.ts"));
    expect(onOpenFile).toHaveBeenCalledWith("C:\\work\\xsterm\\src\\main.ts");
  });

  it("surfaces repository discovery failures and can retry", async () => {
    const terminalId = createTerminalId(12);
    const loadTree = vi
      .fn<GitTreeLoader>()
      .mockRejectedValueOnce("fatal: not a git repository")
      .mockResolvedValueOnce({
        repositoryName: "xsterm",
        rootPath: "C:\\work\\xsterm",
        files: [],
        isTruncated: false,
      });

    render(<GitTreePanel terminalId={terminalId} loadTree={loadTree} />);

    expect((await screen.findByRole("alert")).textContent).toBe("fatal: not a git repository");
    fireEvent.click(screen.getByRole("button", { name: "Refresh Git tree" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByText("This repository has no tracked or untracked files.")).toBeTruthy();
    expect(loadTree).toHaveBeenCalledTimes(2);
  });
});
