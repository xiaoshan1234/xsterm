/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toolbar } from "./Toolbar";
import type { ToolId } from "./types";

afterEach(cleanup);

describe("Toolbar", () => {
  it("places Find second in the toolbar", () => {
    render(<Toolbar activeTool={null} onSelectTool={vi.fn()} onOpenSettings={vi.fn()} />);

    const labels = screen
      .getAllByRole("button")
      .slice(0, 2)
      .map((button) => button.getAttribute("aria-label"));
    expect(labels).toEqual(["Terminal Manager", "Find in Terminal"]);
  });

  it("disables Find when no supported active terminal is available", () => {
    const onSelectTool = vi.fn();
    render(
      <Toolbar
        activeTool={null}
        onSelectTool={onSelectTool}
        onOpenSettings={vi.fn()}
        disabledTools={["find"]}
        disabledToolReason={{ find: "Find is unavailable in TUI mode" }}
      />,
    );

    const find = screen.getByRole("button", { name: "Find in Terminal" });
    expect((find as HTMLButtonElement).disabled).toBe(true);
    expect(find.getAttribute("title")).toBe("Find is unavailable in TUI mode");
    fireEvent.click(find);
    expect(onSelectTool).not.toHaveBeenCalled();
  });

  it("opens Settings without selecting a sidebar tool", () => {
    const onSelectTool = vi.fn();
    const onOpenSettings = vi.fn();
    render(
      <Toolbar activeTool={null} onSelectTool={onSelectTool} onOpenSettings={onOpenSettings} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onSelectTool).not.toHaveBeenCalled();
  });

  it("reorders tool icons with drag and drop", () => {
    const toolOrder: ToolId[] = ["terminal-manager", "find", "files"];
    const onToolOrderChange = vi.fn();
    render(
      <Toolbar
        activeTool={null}
        onSelectTool={vi.fn()}
        onOpenSettings={vi.fn()}
        toolOrder={toolOrder}
        onToolOrderChange={onToolOrderChange}
      />,
    );

    const source = screen
      .getByRole("button", { name: "Terminal Manager" })
      .closest(".shell-toolbar-item") as HTMLElement;
    const items = ["Terminal Manager", "Find in Terminal", "Files"].map(
      (label) =>
        screen.getByRole("button", { name: label }).closest(".shell-toolbar-item") as HTMLElement,
    );
    items.forEach((item, index) => {
      const top = index * 38;
      item.getBoundingClientRect = () =>
        ({
          bottom: top + 34,
          height: 34,
          left: 0,
          right: 48,
          top,
          width: 48,
          x: 0,
          y: top,
          toJSON: () => ({}),
        }) satisfies DOMRect;
    });

    fireEvent.mouseDown(source, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(document, { clientX: 10, clientY: 105 });
    fireEvent.mouseUp(document, { clientX: 10, clientY: 105 });

    expect(onToolOrderChange).toHaveBeenCalledWith(["find", "files", "terminal-manager"]);
  });
});
