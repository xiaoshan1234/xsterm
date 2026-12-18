import { Dialog } from "../../../shared/ui/Dialog";
import { SettingsPanel } from "./SettingsPanel";

interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsDialog({ isOpen, onClose }: SettingsDialogProps) {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Settings"
      description="Customize the appearance, terminal behavior, file opening programs, and keyboard shortcuts."
      size="large"
      className="settings-dialog"
    >
      <SettingsPanel />
    </Dialog>
  );
}
