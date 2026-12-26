import { useMemo, useRef, useState } from "react";
import { isApplicationError } from "../../../models/applicationError";
import { PlusIcon, ShellIcon, SshIcon, TerminalIcon } from "../../../shared/icons/Icon";
import { useApplicationFeedback } from "../../../shared/ui/ApplicationFeedbackContext";
import {
  CreateTerminalDialog,
  useSavedLaunchConfigs,
  type CreatedTerminalRef,
  type LocalTerminalConfig,
  type SshConfig,
} from "../../launch-config";
import { selectTerminalManagerGroups } from "../../terminal";
import "./PaneInitCard.css";

export interface PaneInitCardProps {
  onCreateLocal: (config: LocalTerminalConfig, save: boolean) => Promise<CreatedTerminalRef>;
  onCreateSsh: (config: SshConfig, save: boolean) => Promise<CreatedTerminalRef>;
  onCreateFromSavedConfig: (configId: string) => Promise<void>;
}

export function PaneInitCard({
  onCreateLocal,
  onCreateSsh,
  onCreateFromSavedConfig,
}: PaneInitCardProps) {
  const feedback = useApplicationFeedback();
  const { savedConfigs, groups } = useSavedLaunchConfigs();
  const [createDialogTab, setCreateDialogTab] = useState<"local" | "ssh" | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const terminalItems = useMemo(
    () => selectTerminalManagerGroups(savedConfigs, groups)[0]?.items ?? [],
    [groups, savedConfigs],
  );

  const startSubmitting = () => {
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    return true;
  };

  const endSubmitting = () => {
    isSubmittingRef.current = false;
    setIsSubmitting(false);
  };

  const handleCreate = async <Result,>(create: () => Promise<Result>): Promise<Result> => {
    try {
      return await create();
    } catch (e) {
      if (isApplicationError(e, "terminal-already-attached")) {
        feedback.reportError("Terminal already attached", e);
      } else {
        feedback.reportError("Unable to create terminal", e);
      }
      throw e;
    }
  };

  const handleCreateLocal = (config: LocalTerminalConfig, save: boolean) =>
    handleCreate(() => onCreateLocal(config, save));

  const handleCreateSsh = (config: SshConfig, save: boolean) =>
    handleCreate(() => onCreateSsh(config, save));

  const handleSelectConfig = async (configId: string) => {
    if (!startSubmitting()) return;
    try {
      await onCreateFromSavedConfig(configId);
    } catch (e) {
      if (isApplicationError(e, "terminal-already-attached")) {
        feedback.reportError("Terminal already attached", e);
      } else {
        feedback.reportError("Unable to create terminal", e);
      }
    } finally {
      endSubmitting();
    }
  };

  return (
    <div className="pane-init-card">
      <div className="pane-init-card-inner">
        <div className="pane-init-card-heading">
          <span className="pane-init-card-heading-icon" aria-hidden="true">
            <TerminalIcon size={19} />
          </span>
          <div className="pane-init-card-heading-copy">
            <h2 className="pane-init-card-title">Terminals</h2>
            <p className="pane-init-card-subtitle">Choose a terminal to start.</p>
          </div>
        </div>
        {terminalItems.length === 0 ? (
          <p className="pane-init-card-empty">No terminals yet. Create one to get started.</p>
        ) : (
          <ul className="pane-init-card-terminal-list" aria-label="Terminals">
            {terminalItems.map((terminal) => (
              <li key={terminal.configId}>
                <button
                  type="button"
                  className="pane-init-card-terminal"
                  disabled={isSubmitting}
                  onClick={() => handleSelectConfig(terminal.configId)}
                >
                  <span className="pane-init-card-terminal-icon" aria-hidden="true">
                    {terminal.kind === "local" ? <ShellIcon size={18} /> : <SshIcon size={18} />}
                  </span>
                  <span className="pane-init-card-terminal-copy">
                    <span className="pane-init-card-terminal-name">{terminal.name}</span>
                    <span className="pane-init-card-terminal-detail">{terminal.detail}</span>
                  </span>
                  <span className="pane-init-card-terminal-kind">
                    {terminal.kind === "local" ? "Shell" : "SSH"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="pane-init-card-footer">
          <button
            className="btn btn--secondary pane-init-card-create"
            type="button"
            disabled={isSubmitting}
            onClick={() => setCreateDialogTab("local")}
          >
            <PlusIcon size={16} />
            <span>Create New</span>
          </button>
        </div>
        <CreateTerminalDialog
          isOpen={createDialogTab !== null}
          onClose={() => setCreateDialogTab(null)}
          onCreateLocal={handleCreateLocal}
          onCreateSsh={handleCreateSsh}
          initialTab={createDialogTab ?? "local"}
        />
      </div>
    </div>
  );
}
