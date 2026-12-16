/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCommandNotesState } from "../state/useCommandNotesState";
import { CommandNotesProvider } from "../state/CommandNotesContext";
import { CommandNotesPanel } from "./CommandNotesPanel";

afterEach(cleanup);

function TestPanel({ onInsert }: { onInsert: (command: string) => void }) {
  const state = useCommandNotesState();
  return (
    <CommandNotesProvider value={state.value}>
      <CommandNotesPanel onInsert={onInsert} />
    </CommandNotesProvider>
  );
}

describe("CommandNotesPanel", () => {
  it("creates notes and inserts a command when the note is clicked", () => {
    const onInsert = vi.fn();
    render(<TestPanel onInsert={onInsert} />);

    expect(screen.getByText("Default", { selector: ".command-notes-group-name" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete group Default" })).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "Command" }), {
      target: { value: "git status" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "git status" }));

    expect(onInsert).toHaveBeenCalledWith("git status");
  });

  it("creates custom groups and allows notes to move between groups", () => {
    render(<TestPanel onInsert={vi.fn()} />);

    fireEvent.change(screen.getByRole("textbox", { name: "New group name" }), {
      target: { value: "Deploy" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    expect(screen.getByRole("button", { name: "Delete group Deploy" })).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox", { name: "New note group" }), {
      target: { value: screen.getByRole("option", { name: "Deploy" }).getAttribute("value")! },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Command" }), {
      target: { value: "deploy.sh" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    const groupSelect = screen.getByRole("combobox", { name: "Group for deploy.sh" });
    fireEvent.change(groupSelect, { target: { value: "default" } });
    expect((groupSelect as HTMLSelectElement).value).toBe("default");
  });
});
