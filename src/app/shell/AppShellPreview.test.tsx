/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppShellPreview } from "./AppShellPreview";

afterEach(cleanup);

function toggleBottomAreaFromViewMenu(): void {
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  const bottomArea = screen.getByRole("menuitemcheckbox", { name: "Bottom Area" });
  expect(bottomArea.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(bottomArea);
}

describe("AppShellPreview", () => {
  it("keeps Help as the last primary navigation entry", () => {
    const { container } = render(<AppShellPreview />);

    const entries = Array.from(
      container.querySelectorAll(
        ".navbar-menu > .navbar-item, .navbar-menu > .navbar-menu-root > .navbar-item",
      ),
    );
    const labels = entries.map((element) =>
      element.querySelector(".navbar-primary-label")?.textContent?.trim(),
    );

    expect(labels).toEqual(["Terminal", "View", "Workspace", "Help"]);
    expect(
      entries.every((element) => element.querySelector(".navbar-primary-label") !== null),
    ).toBe(true);
  });

  it("shows a check mark beside Bottom Area while the bottom area is open", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bottom Area" }));
    fireEvent.click(screen.getByRole("button", { name: "View" }));

    const bottomArea = screen.getByRole("menuitemcheckbox", { name: "Bottom Area" });
    expect(bottomArea.getAttribute("aria-checked")).toBe("true");
    expect(bottomArea.textContent).toContain("✓");
  });

  it("lists default-group terminals from the Terminal menu", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));

    expect(screen.getByRole("menuitem", { name: "Local PowerShell" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Production SSH" })).toBeTruthy();
  });

  it("opens the version dialog from Help", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Version" }));

    expect(screen.getByRole("heading", { name: "Version" })).toBeTruthy();
    expect(screen.getByText("Version 0.3.1")).toBeTruthy();
    expect(screen.getByText("Commit abc1234")).toBeTruthy();
  });

  it("opens the update dialog from Help", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Update" }));

    expect(screen.getByRole("heading", { name: "Update" })).toBeTruthy();
    expect(screen.getByText("Current version: 0.3.1")).toBeTruthy();
  });

  it("opens the license dialog from Help", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "License" }));

    expect(screen.getByRole("heading", { name: "License" })).toBeTruthy();
    expect(screen.getByText(/xscore is distributed under the following MIT license/)).toBeTruthy();
  });

  it("opens managers and the global text sender", () => {
    const { container } = render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Terminal Manager" }));
    expect(screen.getByRole("heading", { name: "Terminal Manager" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close Terminal Manager" })).toBeNull();
    expect(screen.getByRole("button", { name: "New Terminal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "New Group" })).toBeTruthy();

    const resizeHandle = screen.getByRole("separator", { name: "Resize Terminal Manager" });
    fireEvent.keyDown(resizeHandle, { key: "ArrowRight" });
    expect(resizeHandle.getAttribute("aria-valuenow")).toBe("208");
    expect(
      screen.getByRole("region", { name: "Terminal Manager" }).getAttribute("style"),
    ).toContain("width: 208px");

    toggleBottomAreaFromViewMenu();
    expect(screen.getByRole("region", { name: "Global text sender" })).toBeTruthy();
    expect(container.querySelector(".shell-bottom-area")).toBeTruthy();
  });

  it("shows the history search field in the right sidebar", () => {
    render(<AppShellPreview />);

    expect(screen.getByRole("textbox", { name: "Search command history" })).toBeTruthy();
  });

  it("switches bottom-area tabs and keeps sender input tabs at the bottom", () => {
    const { container } = render(<AppShellPreview />);

    toggleBottomAreaFromViewMenu();

    const bottomTabs = screen.getByRole("tablist", { name: "Bottom area tabs" });
    expect(
      Array.from(bottomTabs.querySelectorAll('[role="tab"]')).map((tab) => tab.textContent),
    ).toEqual(["Sender", "Terminal"]);
    expect(screen.getByRole("tab", { name: "Sender" }).getAttribute("aria-selected")).toBe("true");

    const sender = container.querySelector(".shell-text-sender");
    expect(sender?.lastElementChild?.classList.contains("shell-text-sender-tabs-row")).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "Terminal" }));
    expect(screen.getByRole("tab", { name: "Terminal" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByRole("region", { name: "Bottom terminal" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Global text sender" })).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Sender" }));
    expect(screen.getByRole("region", { name: "Global text sender" })).toBeTruthy();
  });

  it("closes the bottom area from the tab bar close button", () => {
    const { container } = render(<AppShellPreview />);
    toggleBottomAreaFromViewMenu();

    fireEvent.click(screen.getByRole("button", { name: "Close bottom area" }));

    expect(screen.queryByRole("region", { name: "Global text sender" })).toBeNull();
    expect(
      container
        .querySelector(".shell-bottom-area")
        ?.classList.contains("shell-bottom-area--closed"),
    ).toBe(true);
  });

  it("toggles the shell regions from the View menu", () => {
    const { container } = render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const leftArea = screen.getByRole("menuitemcheckbox", { name: "Left Area" });
    const bottomArea = screen.getByRole("menuitemcheckbox", { name: "Bottom Area" });
    const rightArea = screen.getByRole("menuitemcheckbox", { name: "Right Area" });
    expect(leftArea.getAttribute("aria-checked")).toBe("false");
    expect(bottomArea.getAttribute("aria-checked")).toBe("false");
    expect(rightArea.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("menuitemcheckbox", { name: "Sender" })).toBeNull();

    fireEvent.click(leftArea);
    expect(screen.getByRole("heading", { name: "Terminal Manager" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Application tools" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(
      screen.getByRole("menuitemcheckbox", { name: "Left Area" }).getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Left Area" }));
    expect(screen.queryByRole("heading", { name: "Terminal Manager" })).toBeNull();
    expect(screen.getByRole("navigation", { name: "Application tools" })).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Right sidebar" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bottom Area" }));
    expect(screen.getByRole("region", { name: "Global text sender" })).toBeTruthy();
    expect(container.querySelector(".shell-bottom-bar")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Right Area" }));
    expect(screen.queryByRole("complementary", { name: "Right sidebar" })).toBeNull();
    expect(container.querySelector(".shell-right-area-slot")?.hasAttribute("hidden")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Right Area" }));
    expect(screen.getByRole("button", { name: "History" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("opens Settings as a dialog instead of a sidebar panel", () => {
    const { container } = render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();

    const closeButton = container.querySelector<HTMLButtonElement>(
      ".settings-dialog .dialog-close",
    );
    expect(closeButton).not.toBeNull();
    fireEvent.click(closeButton!);
    expect(screen.queryByRole("heading", { name: "Settings" })).toBeNull();
  });

  it("shows the focused pane details in the bottom bar", () => {
    const { container } = render(<AppShellPreview />);

    const runtimeStatus = container.querySelector(".shell-bottom-runtime");
    expect(runtimeStatus?.textContent).toContain("Local PowerShell");
    expect(runtimeStatus?.textContent).toContain("Local");
    expect(runtimeStatus?.textContent).toContain("pwsh / Main");
    expect(runtimeStatus?.textContent).toContain("120×36");
    expect(runtimeStatus?.textContent).toContain("Pane 1/2");
    expect(screen.queryByRole("button", { name: /Runtime status/ })).toBeNull();
    expect(container.querySelector(".shell-bottom-bar")?.querySelectorAll("button")).toHaveLength(
      2,
    );
    expect(screen.getByRole("button", { name: "Previous bookmark" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next bookmark" })).toBeTruthy();
  });

  it("shows saved tmux sessions grouped by their base configuration", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Tmux Manager" }));
    expect(screen.getByRole("button", { name: "WSL" })).toBeTruthy();
    expect(screen.getByText("WSL work")).toBeTruthy();
    expect(screen.getByText("WSL codex")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mac" })).toBeTruthy();

    fireEvent.contextMenu(screen.getByText("WSL work"));
    expect(screen.getByRole("button", { name: "Detach" })).toBeTruthy();
  });

  it("closes a specific non-default workspace from the workspace menu", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Switch workspace: Default" }));
    expect(screen.queryByRole("button", { name: "Close workspace Default" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close workspace Project X" }));

    fireEvent.click(screen.getByRole("button", { name: "Switch workspace: Default" }));
    expect(screen.queryByRole("menuitemradio", { name: "Project X" })).toBeNull();
    expect(screen.getByRole("menuitemradio", { name: "Infrastructure" })).toBeTruthy();
  });

  it("switches the active workspace from the nav bar", () => {
    render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Switch workspace: Default" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Project X" }));

    expect(screen.getByRole("button", { name: "Switch workspace: Project X" })).toBeTruthy();
  });

  it("resizes the bottom area with the keyboard", () => {
    const { container } = render(<AppShellPreview />);

    toggleBottomAreaFromViewMenu();
    const bottomArea = container.querySelector(".shell-bottom-area") as HTMLDivElement;
    const resizer = screen.getByRole("separator", { name: "Resize bottom area" });

    expect(bottomArea.style.height).toBe("400px");
    fireEvent.keyDown(resizer, { key: "ArrowUp" });
    expect(bottomArea.style.height).toBe("408px");
    fireEvent.keyDown(resizer, { key: "ArrowDown" });
    expect(bottomArea.style.height).toBe("400px");
  });

  it("blocks the app shell while an error dialog is open", () => {
    const { container } = render(<AppShellPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Error" }));

    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(container.querySelector(".shell-content")?.hasAttribute("inert")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(container.querySelector(".shell-content")?.hasAttribute("inert")).toBe(false);
  });
});
