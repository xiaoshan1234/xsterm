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

    expect(screen.getByText("default", { selector: ".command-notes-group-name" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete group default" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add Note" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Command" }), {
      target: { value: "git status" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "git status" }));

    expect(onInsert).toHaveBeenCalledWith("git status");
  });

  it("creates custom groups and adds notes to the selected group", () => {
    render(<TestPanel onInsert={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "New Group" }));
    fireEvent.change(screen.getByRole("textbox", { name: "New group name" }), {
      target: { value: "Deploy" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByRole("button", { name: "Delete group Deploy" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Add Note" }));
    fireEvent.change(screen.getByRole("combobox", { name: "New note group" }), {
      target: { value: screen.getByRole("option", { name: "Deploy" }).getAttribute("value")! },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Command" }), {
      target: { value: "deploy.sh" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByRole("button", { name: "deploy.sh" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Group for deploy.sh" })).toBeNull();
  });
});
