/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalTextSender } from "./GlobalTextSender";

const TARGETS = [
  {
    id: "target-1",
    label: "Local PowerShell",
    breadcrumb: "Default / Main / Pane 1",
    status: "Connected",
    isAvailable: true,
  },
];

afterEach(cleanup);

describe("GlobalTextSender", () => {
  it("switches from Send to Pause and Stop while sending", async () => {
    const onSend = vi.fn(() => new Promise<void>(() => undefined));
    render(
      <GlobalTextSender
        targets={TARGETS}
        selectedTargetId="target-1"
        onSelectTarget={vi.fn()}
        onSend={onSend}
      />,
    );

    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "Sender input" }), {
      target: { value: "first line" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("first line\r"));

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Stopped at");
  });

  it("keeps text isolated between input tabs", () => {
    render(
      <GlobalTextSender
        targets={TARGETS}
        selectedTargetId="target-1"
        onSelectTarget={vi.fn()}
        onSend={async () => undefined}
      />,
    );

    const input = screen.getByRole("textbox", { name: "Sender input" });
    fireEvent.change(input, { target: { value: "first tab" } });
    fireEvent.click(screen.getByRole("button", { name: "Add sender tab" }));
    expect(screen.getByRole("tab", { name: "Tab 1" }).getAttribute("aria-selected")).toBe("true");
    expect(
      (screen.getByRole("textbox", { name: "Sender input" }) as HTMLTextAreaElement).value,
    ).toBe("");

    fireEvent.change(screen.getByRole("textbox", { name: "Sender input" }), {
      target: { value: "second tab" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "default" }));

    expect(
      (screen.getByRole("textbox", { name: "Sender input" }) as HTMLTextAreaElement).value,
    ).toBe("first tab");
  });

  it("switches between line and character rate controls", () => {
    render(
      <GlobalTextSender
        targets={TARGETS}
        selectedTargetId="target-1"
        onSelectTarget={vi.fn()}
        onSend={async () => undefined}
      />,
    );

    expect(screen.getByRole("spinbutton", { name: "Lines per second" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Character" }));
    expect(screen.getByRole("spinbutton", { name: "Characters per second" })).toBeTruthy();
    expect(screen.getByText("chars/s")).toBeTruthy();
  });

  it("keeps one permanent default sender tab for inserted commands", () => {
    const onInsertRequestHandled = vi.fn();
    const { rerender } = render(
      <GlobalTextSender
        targets={TARGETS}
        selectedTargetId="target-1"
        onSelectTarget={vi.fn()}
        onSend={async () => undefined}
      />,
    );

    expect(screen.getByRole("tab", { name: "default" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByRole("button", { name: "Close default" })).toBeNull();

    rerender(
      <GlobalTextSender
        targets={TARGETS}
        selectedTargetId="target-1"
        onSelectTarget={vi.fn()}
        onSend={async () => undefined}
        insertRequest={{ id: 1, text: "git status" }}
        onInsertRequestHandled={onInsertRequestHandled}
      />,
    );

    expect(screen.getAllByRole("tab", { name: "default" })).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "default" }).getAttribute("aria-selected")).toBe("true");
    expect(
      (screen.getByRole("textbox", { name: "Sender input" }) as HTMLTextAreaElement).value,
    ).toBe("git status");
    expect(onInsertRequestHandled).toHaveBeenCalledWith(1);

    rerender(
      <GlobalTextSender
        targets={TARGETS}
        selectedTargetId="target-1"
        onSelectTarget={vi.fn()}
        onSend={async () => undefined}
        insertRequest={{ id: 2, text: "npm test" }}
        onInsertRequestHandled={onInsertRequestHandled}
      />,
    );

    expect(screen.getAllByRole("tab", { name: "default" })).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "default" }).getAttribute("aria-selected")).toBe("true");
    expect(
      (screen.getByRole("textbox", { name: "Sender input" }) as HTMLTextAreaElement).value,
    ).toBe("npm test");
    expect(onInsertRequestHandled).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole("button", { name: "Add sender tab" }));
    expect(screen.getByRole("tab", { name: "Tab 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close Tab 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close default" })).toBeNull();
  });
});
