import { useEffect, useState, type ReactNode } from "react";
import {
  MAX_RIGHT_SIDEBAR_WIDTH,
  MIN_RIGHT_SIDEBAR_WIDTH,
  useRightSidebarWidth,
} from "./useRightSidebarWidth";
import "./RightSidebar.css";

export interface RightSidebarPanel {
  id: string;
  label: string;
  icon: ReactNode;
  content: ReactNode;
}

interface RightSidebarProps {
  panels: readonly RightSidebarPanel[];
}

export function RightSidebar({ panels }: RightSidebarProps) {
  const [activePanelId, setActivePanelId] = useState(panels[0]?.id ?? "");
  const { width, startResize, nudgeWidth } = useRightSidebarWidth();

  useEffect(() => {
    if (!panels.some((panel) => panel.id === activePanelId)) {
      setActivePanelId(panels[0]?.id ?? "");
    }
  }, [activePanelId, panels]);

  if (panels.length === 0) return null;

  const activePanel = panels.find((panel) => panel.id === activePanelId) ?? panels[0];

  return (
    <aside
      className="shell-right-sidebar"
      aria-label="Right sidebar"
      style={{ width: `${width}px` }}
    >
      <nav className="shell-right-sidebar-tabs" aria-label="Right sidebar tools">
        {panels.map((panel) => {
          const isActive = panel.id === activePanel.id;
          return (
            <button
              key={panel.id}
              type="button"
              className={`shell-right-sidebar-tab${
                isActive ? " shell-right-sidebar-tab--active" : ""
              }`}
              aria-label={panel.label}
              aria-pressed={isActive}
              title={panel.label}
              onClick={() => setActivePanelId(panel.id)}
            >
              <span className="shell-right-sidebar-tab-icon">{panel.icon}</span>
              <span className="shell-right-sidebar-tab-label">{panel.label}</span>
            </button>
          );
        })}
      </nav>
      <section
        className="shell-right-sidebar-body"
        aria-label={activePanel.label}
        data-panel={activePanel.id}
      >
        {activePanel.content}
      </section>
      <div
        className="shell-right-sidebar-resizer"
        role="separator"
        aria-label="Resize right sidebar"
        aria-orientation="vertical"
        aria-valuemin={MIN_RIGHT_SIDEBAR_WIDTH}
        aria-valuemax={MAX_RIGHT_SIDEBAR_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        onMouseDown={startResize}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            nudgeWidth(8);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            nudgeWidth(-8);
          }
        }}
      />
    </aside>
  );
}
