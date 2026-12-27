/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RightSidebar } from "./RightSidebar";

afterEach(cleanup);

describe("RightSidebar", () => {
  it("switches panels from its top icon tabs", () => {
    render(
      <RightSidebar
        panels={[
          { id: "history", label: "History", icon: <span>H</span>, content: "Recent commands" },
          { id: "details", label: "Details", icon: <span>D</span>, content: "Item details" },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: "History" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByText("Recent commands")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Details" }));

    expect(screen.getByRole("button", { name: "Details" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByText("Item details")).toBeTruthy();
    expect(screen.queryByText("Recent commands")).toBeNull();
  });

  it("resizes from its leading edge with keyboard controls", () => {
    render(
      <RightSidebar
        panels={[{ id: "history", label: "History", icon: null, content: "Recent commands" }]}
      />,
    );

    const resizer = screen.getByRole("separator", { name: "Resize right sidebar" });
    expect(resizer.getAttribute("aria-valuenow")).toBe("280");

    fireEvent.keyDown(resizer, { key: "ArrowLeft" });
    expect(resizer.getAttribute("aria-valuenow")).toBe("288");
    expect(screen.getByRole("complementary", { name: "Right sidebar" }).style.width).toBe("288px");

    fireEvent.keyDown(resizer, { key: "ArrowRight" });
    expect(resizer.getAttribute("aria-valuenow")).toBe("280");
  });
});
