import { useTheme } from "../../../shared/theme/ThemeContext";
import { FormCheckboxField } from "../../../shared/ui/FormCheckboxField";
import { FormSelectField } from "../../../shared/ui/FormSelectField";
import { FormTextField } from "../../../shared/ui/FormTextField";
import { useSessionPreferences } from "../state/SessionPreferencesContext";
import { KeybindingsPanel } from "./KeybindingsPanel";
import "./SettingsPanel.css";

export function SettingsPanel() {
  const { currentThemeKey, setTheme, themeKeys } = useTheme();
  const { globalLocalEcho, setGlobalLocalEcho, fileOpenPrograms, updateFileOpenProgram } =
    useSessionPreferences();

  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h2 className="settings-section-title">Appearance</h2>
        <div className="settings-section-body">
          <FormSelectField
            label="Theme"
            value={currentThemeKey}
            options={themeKeys.map((key) => ({ value: key, label: key }))}
            onChange={setTheme}
          />
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Terminal</h2>
        <div className="settings-section-body">
          <FormCheckboxField
            label="Global local echo"
            checked={globalLocalEcho}
            onChange={setGlobalLocalEcho}
          />
          <p className="settings-section-hint">
            Echo typed input locally instead of waiting for the shell to send it back.
          </p>
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">File Opening</h2>
        <div className="settings-section-body">
          <FormTextField
            label="Image program"
            value={fileOpenPrograms.image || undefined}
            placeholder="Executable path; leave empty for system default"
            onChange={(value) => updateFileOpenProgram("image", value ?? "")}
          />
          <FormTextField
            label="Text program"
            value={fileOpenPrograms.text || undefined}
            placeholder="Executable path; leave empty for system default"
            onChange={(value) => updateFileOpenProgram("text", value ?? "")}
          />
          <FormTextField
            label="Video program"
            value={fileOpenPrograms.video || undefined}
            placeholder="Executable path; leave empty for system default"
            onChange={(value) => updateFileOpenProgram("video", value ?? "")}
          />
          <p className="settings-section-hint">
            Used when a file is opened from Files or the Git tree. Leave a field empty to use the
            system default program.
          </p>
        </div>
      </section>

      <KeybindingsPanel />
    </div>
  );
}
