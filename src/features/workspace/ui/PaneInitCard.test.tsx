/** @vitest-environment jsdom */

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LaunchConfigProvider,
  type SavedLaunchConfigsContextType,
  type SavedTerminalConfig,
  type TerminalGroup,
} from "../../launch-config";
import { PaneInitCard } from "./PaneInitCard";

afterEach(cleanup);

const launchConfigValue = {
  savedConfigs: [],
  groups: [],
  saveConfigOnly: () => {
    throw new Error("Not used in this test");
  },
  removeConfig: vi.fn(),
  addToGroup: vi.fn(),
  removeFromGroup: vi.fn(),
  moveConfigToGroup: vi.fn(),
  createGroup: vi.fn(),
  deleteGroup: vi.fn(),
  renameGroup: vi.fn(),
  updateConfig: vi.fn(),
  toggleGroup: vi.fn(),
} satisfies SavedLaunchConfigsContextType;

function renderWithLaunchConfig(
  children: ReactNode,
  savedConfigs: SavedTerminalConfig[] = [],
  groups: TerminalGroup[] = [],
) {
  return render(
    <LaunchConfigProvider value={{ ...launchConfigValue, savedConfigs, groups }}>
      {children}
    </LaunchConfigProvider>,
  );
}

describe("PaneInitCard", () => {
  it("lists terminals with Create New and without Open Saved", async () => {
    const onCreateFromSavedConfig = vi.fn(async () => undefined);
    renderWithLaunchConfig(
      <PaneInitCard
        onCreateLocal={vi.fn()}
        onCreateSsh={vi.fn()}
        onCreateFromSavedConfig={onCreateFromSavedConfig}
      />,
      [
        {
          id: "local-1",
          name: "Local PowerShell",
          version: 1,
          type: "local",
          config: { shellTemplate: "powershell" },
        },
        {
          id: "ssh-1",
          name: "Production",
          version: 1,
          type: "ssh",
          config: {
            host: "prod",
            port: 22,
            username: "deploy",
            authType: "password",
          },
        },
      ],
      [{ id: 0, name: "Ungrouped", configIds: [], collapsed: false }],
    );

    expect(screen.getByRole("button", { name: /Local PowerShell/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Production/ })).toBeTruthy();
    expect(screen.getByText("Shell")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create New" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open Saved" })).toBeNull();
    expect(screen.queryByText(/default/i)).toBeNull();
    expect(screen.getByRole("heading", { name: "Terminals" })).toBeTruthy();
    expect(screen.queryByText("Choose a terminal to start.")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Local PowerShell/ }));
    await waitFor(() => expect(onCreateFromSavedConfig).toHaveBeenCalledWith("local-1"));
  });

  it("keeps Create New available when no terminals are configured", () => {
    renderWithLaunchConfig(
      <PaneInitCard
        onCreateLocal={vi.fn()}
        onCreateSsh={vi.fn()}
        onCreateFromSavedConfig={vi.fn()}
      />,
    );

    expect(screen.getByText(/No terminals yet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create New" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open Saved" })).toBeNull();
  });
});
