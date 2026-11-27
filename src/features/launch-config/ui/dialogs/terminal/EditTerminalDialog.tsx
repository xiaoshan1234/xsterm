import { useMemo } from "react";
import type { SavedTerminalConfig, TerminalGroup } from "../../../contracts";
import { Dialog } from "../../../../../shared/ui/Dialog";
import { FormField } from "../../../../../shared/ui/FormField";
import { DEFAULT_GROUP_ID } from "../../../constants";
import { useSavedLaunchConfigs } from "../../../state/LaunchConfigContext";
import SessionTab from "./ConnectionTab";
import { validateSshConfig } from "./SshTerminalForm";
import { SessionFormLayout, type SessionFormSidebarItem } from "./TerminalFormLayout";
import { SessionFormPanels } from "./TerminalFormPanels";
import { useTerminalForm } from "./useTerminalForm";
import { DEFAULT_SSH, SHELL_SIDEBAR_ITEMS, SSH_SIDEBAR_ITEMS } from "./terminalDialogItems";
import "./EditTerminalDialog.css";

export type EditableTerminalConfig = Extract<SavedTerminalConfig, { type: "local" | "ssh" }>;

interface EditTerminalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  config: EditableTerminalConfig;
  groups: TerminalGroup[];
  groupId: number | null;
  onSave: (config: EditableTerminalConfig, groupId: number | null) => void;
}

export function EditTerminalDialog({
  isOpen,
  onClose,
  config,
  groups,
  groupId,
  onSave,
}: EditTerminalDialogProps) {
  const { updateConfig } = useSavedLaunchConfigs();
  const form = useTerminalForm({
    isOpen,
    initialConfigId: config.id,
    initialName: config.name,
    initialGroupId: groupId ?? DEFAULT_GROUP_ID,
    initialLocalConfig: config.type === "local" ? config.config : {},
    initialSshConfig: config.type === "ssh" ? config.config : DEFAULT_SSH,
    initialDisplayConfig: config.displayConfig,
  });

  const sidebarItems = useMemo(
    () => (config.type === "ssh" ? SSH_SIDEBAR_ITEMS : SHELL_SIDEBAR_ITEMS),
    [config.type],
  );

  const handleSave = () => {
    const name = form.name.trim();
    if (!name) {
      form.setError("Terminal name is required.");
      return;
    }
    if (config.type === "ssh") {
      const validationError = validateSshConfig(form.sshConfig);
      if (validationError) {
        form.setError(validationError);
        form.setSectionId("connection");
        return;
      }
    }

    const updatedConfig: SavedTerminalConfig =
      config.type === "ssh"
        ? {
            ...config,
            name,
            config: form.sshConfig,
            displayConfig: form.displayConfig,
          }
        : {
            ...config,
            name,
            config: form.localConfig,
            displayConfig: form.displayConfig,
          };
    updateConfig(updatedConfig);
    onSave(updatedConfig, form.selectedGroupId);
    onClose();
  };

  const sessionFields = (
    <>
      <SessionTab
        connectionType={config.type}
        onConnectionTypeChange={() => undefined}
        name={form.name}
        onNameChange={form.setName}
        selectedGroupId={form.selectedGroupId}
        onGroupChange={form.setSelectedGroupId}
        groups={groups}
        localConfig={form.localConfig}
        onLocalConfigChange={form.setLocalConfig}
        sshConfig={form.sshConfig}
        onSshConfigChange={(sshConfig) => {
          form.setSshConfig(sshConfig);
          form.setError("");
        }}
        hideConnectionSwitcher
        hideNameAndGroup
      />
      <section className="edit-terminal-identity">
        <div className="edit-terminal-identity__heading">
          <span className="edit-terminal-identity__title">Identity</span>
          <span className="edit-terminal-identity__hint">
            How this terminal appears in the manager
          </span>
        </div>
        <div className="edit-terminal-fields">
          <FormField label="Name">
            <input
              type="text"
              value={form.name}
              onChange={(event) => form.setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") handleSave();
              }}
              autoFocus
            />
          </FormField>
          <FormField label="Group">
            <select
              value={form.selectedGroupId}
              onChange={(event) => form.setSelectedGroupId(Number(event.target.value))}
            >
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </FormField>
        </div>
      </section>
    </>
  );

  const sidebarItemProps: SessionFormSidebarItem[] = sidebarItems.map((item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    active: item.id === form.sectionId,
    onClick: () => {
      form.setSectionId(item.id);
      form.setError("");
    },
  }));

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Terminal"
      description="Tune the launch configuration, terminal behavior, and appearance for this saved terminal."
      className="edit-terminal-dialog"
      footer={
        <div className="dialog-footer-buttons">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn--primary" onClick={handleSave}>
            Save
          </button>
        </div>
      }
    >
      <SessionFormLayout sidebarItems={sidebarItemProps} sidebarLabel="Configuration">
        <SessionFormPanels
          form={form}
          connectionType={config.type}
          renderSessionSection={() => sessionFields}
        />
      </SessionFormLayout>
    </Dialog>
  );
}
