import { useMemo, useState } from "react";
import {
  DEFAULT_COMMAND_NOTE_GROUP_ID,
  normalizeCommandNoteText,
  type CommandNoteGroup,
} from "../contracts";
import { useCommandNotes } from "../state/CommandNotesContext";
import { CloseIcon, ChevronIcon } from "../../../shared/icons/Icon";
import { Dialog } from "../../../shared/ui/Dialog";
import { FormField } from "../../../shared/ui/FormField";
import { ManagerActionButton, ManagerPanelFrame } from "../../../shared/ui/ManagerPanel";
import "./CommandNotesPanel.css";

interface CommandNotesPanelProps {
  onInsert: (command: string) => void;
}

export function CommandNotesPanel({ onInsert }: CommandNotesPanelProps) {
  const { groups, notes, addNote, removeNote, addGroup, removeGroup } = useCommandNotes();
  const [command, setCommand] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState(DEFAULT_COMMAND_NOTE_GROUP_ID);
  const [groupName, setGroupName] = useState("");
  const [activeDialog, setActiveDialog] = useState<"note" | "group" | null>(null);
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<ReadonlySet<string>>(() => new Set());
  const normalizedCommand = normalizeCommandNoteText(command);
  const normalizedGroupName = groupName.trim();
  const isDuplicateGroupName = groups.some(
    (group) => group.name.toLocaleLowerCase() === normalizedGroupName.toLocaleLowerCase(),
  );
  const notesByGroup = useMemo(() => {
    const groupedNotes = new Map<string, typeof notes>();
    for (const group of groups) {
      groupedNotes.set(
        group.id,
        notes.filter((note) => note.groupId === group.id),
      );
    }
    return groupedNotes;
  }, [groups, notes]);

  const handleAddNote = () => {
    if (!normalizedCommand) return;
    addNote(normalizedCommand, selectedGroupId);
    setCommand("");
    setActiveDialog(null);
  };

  const handleAddGroup = () => {
    if (!normalizedGroupName || isDuplicateGroupName) return;
    addGroup(normalizedGroupName);
    setGroupName("");
    setActiveDialog(null);
  };

  const handleRemoveGroup = (groupId: string) => {
    removeGroup(groupId);
    if (selectedGroupId === groupId) {
      setSelectedGroupId(DEFAULT_COMMAND_NOTE_GROUP_ID);
    }
  };

  const toggleGroup = (groupId: string) => {
    setCollapsedGroupIds((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  return (
    <>
      <ManagerPanelFrame
        footer={
          <>
            <ManagerActionButton
              label="Add Note"
              variant="primary"
              onClick={() => {
                setCommand("");
                setActiveDialog("note");
              }}
            />
            <ManagerActionButton
              label="New Group"
              onClick={() => {
                setGroupName("");
                setActiveDialog("group");
              }}
            />
          </>
        }
      >
        <div className="command-notes-list">
          {groups.map((group) => (
            <CommandNoteGroupSection
              key={group.id}
              group={group}
              notes={notesByGroup.get(group.id) ?? []}
              isExpanded={!collapsedGroupIds.has(group.id)}
              onToggle={() => toggleGroup(group.id)}
              onInsert={onInsert}
              onRemoveNote={removeNote}
              onRemoveGroup={handleRemoveGroup}
            />
          ))}
        </div>
      </ManagerPanelFrame>

      <Dialog
        isOpen={activeDialog === "note"}
        onClose={() => setActiveDialog(null)}
        title="Add Command Note"
        description="Save a command and choose which group it belongs to."
        size="small"
        className="command-notes-dialog"
        footer={
          <div className="dialog-footer-buttons">
            <button className="btn btn--secondary" onClick={() => setActiveDialog(null)}>
              Cancel
            </button>
            <button
              className="btn btn--primary"
              disabled={!normalizedCommand}
              onClick={handleAddNote}
            >
              Add
            </button>
          </div>
        }
      >
        <FormField label="Command">
          <input
            type="text"
            aria-label="Command"
            placeholder="Enter a single-line command"
            spellCheck={false}
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && handleAddNote()}
            autoFocus
          />
        </FormField>
        <FormField label="Group">
          <select
            aria-label="New note group"
            value={selectedGroupId}
            onChange={(event) => setSelectedGroupId(event.target.value)}
          >
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </FormField>
      </Dialog>

      <Dialog
        isOpen={activeDialog === "group"}
        onClose={() => setActiveDialog(null)}
        title="Create Group"
        size="small"
        className="command-notes-dialog"
        footer={
          <div className="dialog-footer-buttons">
            <button className="btn btn--secondary" onClick={() => setActiveDialog(null)}>
              Cancel
            </button>
            <button
              className="btn btn--primary"
              disabled={!normalizedGroupName || isDuplicateGroupName}
              onClick={handleAddGroup}
            >
              Create
            </button>
          </div>
        }
      >
        {isDuplicateGroupName && (
          <div className="dialog-error">A group with this name already exists</div>
        )}
        <FormField label="Group Name">
          <input
            type="text"
            aria-label="New group name"
            placeholder="e.g., Deploy, Database"
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && handleAddGroup()}
            autoFocus
          />
        </FormField>
      </Dialog>
    </>
  );
}

interface CommandNoteGroupSectionProps {
  group: CommandNoteGroup;
  notes: readonly {
    id: string;
    command: string;
    groupId: string;
  }[];
  isExpanded: boolean;
  onToggle: () => void;
  onInsert: (command: string) => void;
  onRemoveNote: (noteId: string) => void;
  onRemoveGroup: (groupId: string) => void;
}

function CommandNoteGroupSection({
  group,
  notes,
  isExpanded,
  onToggle,
  onInsert,
  onRemoveNote,
  onRemoveGroup,
}: CommandNoteGroupSectionProps) {
  const isDefaultGroup = group.id === DEFAULT_COMMAND_NOTE_GROUP_ID;

  return (
    <section className="command-notes-group">
      <div className="command-notes-group-header">
        <button
          type="button"
          className="command-notes-group-toggle"
          aria-expanded={isExpanded}
          onClick={onToggle}
        >
          <span
            className={`command-notes-chevron${isExpanded ? " command-notes-chevron--open" : ""}`}
          >
            <ChevronIcon size={12} />
          </span>
          <span className="command-notes-group-name">{group.name}</span>
          <span className="command-notes-count">{notes.length}</span>
        </button>
        {!isDefaultGroup && (
          <button
            type="button"
            className="command-notes-icon-button command-notes-icon-button--danger"
            aria-label={`Delete group ${group.name}`}
            title="Delete group and move its notes to default"
            onClick={() => onRemoveGroup(group.id)}
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>
      {isExpanded && (
        <div className="command-notes-group-items">
          {notes.length === 0 ? (
            <p className="command-notes-empty">No commands in this group.</p>
          ) : (
            notes.map((note) => (
              <div key={note.id} className="command-note-row">
                <button
                  type="button"
                  className="command-note-insert"
                  title="Insert into Sender input"
                  onClick={() => onInsert(note.command)}
                >
                  <code>{note.command}</code>
                </button>
                <button
                  type="button"
                  className="command-notes-icon-button command-notes-icon-button--danger"
                  aria-label={`Delete command ${note.command}`}
                  title="Delete command note"
                  onClick={() => onRemoveNote(note.id)}
                >
                  <CloseIcon size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
