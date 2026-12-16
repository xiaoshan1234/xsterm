/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toolbar } from "./Toolbar";

afterEach(cleanup);

describe("Toolbar", () => {
  it("places Find second in the toolbar", () => {
    render(<Toolbar activeTool={null} onSelectTool={vi.fn()} />);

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
});
