/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../../../shared/theme/ThemeContext";
import { getDefaultKeybindings } from "../keybindings/keybindingDefaults";
import { SessionPreferencesProvider } from "../state/SessionPreferencesContext";
import { SettingsPanel } from "./SettingsPanel";

afterEach(cleanup);

describe("SettingsPanel", () => {
  it("updates the configured program for each file category", () => {
    const updateFileOpenProgram = vi.fn();
    render(
      <ThemeProvider>
        <SessionPreferencesProvider
          value={{
            globalLocalEcho: false,
            setGlobalLocalEcho: vi.fn(),
            fileOpenPrograms: { image: "", text: "", video: "" },
            updateFileOpenProgram,
            keybindings: getDefaultKeybindings(),
            updateKeybinding: vi.fn(),
            resetKeybinding: vi.fn(),
            resetAllKeybindings: vi.fn(),
          }}
        >
          <SettingsPanel />
        </SessionPreferencesProvider>
      </ThemeProvider>,
    );

    fireEvent.change(screen.getByLabelText("Image program"), {
      target: { value: "C:\\Apps\\image.exe" },
    });
    fireEvent.change(screen.getByLabelText("Text program"), {
      target: { value: "C:\\Apps\\editor.exe" },
    });
    fireEvent.change(screen.getByLabelText("Video program"), {
      target: { value: "C:\\Apps\\player.exe" },
    });

    expect(updateFileOpenProgram).toHaveBeenNthCalledWith(1, "image", "C:\\Apps\\image.exe");
    expect(updateFileOpenProgram).toHaveBeenNthCalledWith(2, "text", "C:\\Apps\\editor.exe");
    expect(updateFileOpenProgram).toHaveBeenNthCalledWith(3, "video", "C:\\Apps\\player.exe");
  });
});
