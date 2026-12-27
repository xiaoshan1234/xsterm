/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type TmuxManagerGroupViewData } from "../viewModels/managerViewModel";
import { TmuxManagerPanel } from "./TmuxManagerPanel";

afterEach(cleanup);

const groups: readonly TmuxManagerGroupViewData[] = [
  {
    key: "wsl-base",
    name: "WSL",
    items: [
      {
        configId: "work",
        name: "WSL work",
        baseConfigId: "wsl-base",
        baseConfigName: "WSL",
        transport: "wsl",
        isOpen: true,
      },
      {
        configId: "codex",
        name: "WSL codex",
        baseConfigId: "wsl-base",
        baseConfigName: "WSL",
        transport: "wsl",
        isOpen: false,
      },
    ],
  },
  {
    key: "unassigned",
    name: "Unassigned",
    items: [
      {
        configId: "legacy",
        name: "Legacy",
        transport: "local",
        isOpen: false,
      },
    ],
  },
];

describe("TmuxManagerPanel", () => {
  it("creates a session directly from the selected saved configuration", () => {
    const onCreateTmuxFromConfig = vi.fn();
    render(
      <TmuxManagerPanel
        groups={groups}
        onCreateTmux={() => undefined}
        onCreateTmuxFromConfig={onCreateTmuxFromConfig}
        onAttachTmuxFromConfig={() => undefined}
        onNewTmux={() => undefined}
        onOpenConfig={() => undefined}
        onEditConfig={() => undefined}
        onRemoveConfig={() => undefined}
        onDetachConfig={() => undefined}
      />,
    );

    fireEvent.contextMenu(screen.getByRole("option", { name: /^WSL work/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(onCreateTmuxFromConfig).toHaveBeenCalledWith("work");
  });

  it("attaches directly from the selected saved configuration", () => {
    const onAttachTmuxFromConfig = vi.fn();
    render(
      <TmuxManagerPanel
        groups={groups}
        onCreateTmux={() => undefined}
        onCreateTmuxFromConfig={() => undefined}
        onAttachTmuxFromConfig={onAttachTmuxFromConfig}
        onNewTmux={() => undefined}
        onOpenConfig={() => undefined}
        onEditConfig={() => undefined}
        onRemoveConfig={() => undefined}
        onDetachConfig={() => undefined}
      />,
    );

    fireEvent.contextMenu(screen.getByRole("option", { name: /^WSL codex/ }));
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));

    expect(onAttachTmuxFromConfig).toHaveBeenCalledWith("codex");
  });

  it("groups sessions by base configuration and collapses a directory", () => {
    const onDetachConfig = vi.fn();
    render(
      <TmuxManagerPanel
        groups={groups}
        onCreateTmux={() => undefined}
        onCreateTmuxFromConfig={() => undefined}
        onAttachTmuxFromConfig={() => undefined}
        onNewTmux={() => undefined}
        onOpenConfig={() => undefined}
        onEditConfig={() => undefined}
        onRemoveConfig={() => undefined}
        onDetachConfig={onDetachConfig}
      />,
    );

    expect(screen.getByText("WSL work")).toBeTruthy();
    expect(screen.getByText("WSL codex")).toBeTruthy();
    expect(screen.getByText("Legacy")).toBeTruthy();

    const openRow = screen.getByRole("option", { name: /^WSL work/ });
    fireEvent.contextMenu(openRow);
    fireEvent.click(screen.getByRole("button", { name: "Detach" }));
    expect(onDetachConfig).toHaveBeenCalledWith("work");

    const closedRow = screen.getByRole("option", { name: /^WSL codex/ });
    fireEvent.contextMenu(closedRow);
    expect(screen.getByRole("button", { name: "Detach" })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("button", { name: "WSL" }));
    expect(screen.queryByText("WSL work")).toBeNull();
    expect(screen.queryByText("WSL codex")).toBeNull();
  });
});
