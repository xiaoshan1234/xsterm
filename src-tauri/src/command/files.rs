use std::sync::Arc;

use tauri::State;

use crate::connect::registry::TerminalRegistry;
use crate::shared::files::{FileDirectoryListing, FileTransferMode};

/// List a directory reachable from the active terminal. Local sessions use
/// the host filesystem; SSH sessions and remote tmux panes use SFTP.
#[tauri::command]
pub async fn list_session_directory(
    terminal_id: u32,
    path: Option<String>,
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<FileDirectoryListing, String> {
    state
        .list_session_directory(terminal_id, path.as_deref())
        .await
}

/// Copy or move a file or folder into another folder on the same session
/// filesystem.
#[tauri::command]
pub async fn transfer_session_path(
    terminal_id: u32,
    source_path: String,
    destination_directory: String,
    mode: FileTransferMode,
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<(), String> {
    state
        .transfer_session_path(terminal_id, &source_path, &destination_directory, mode)
        .await
}

/// Open a file reachable from the active terminal with the configured local
/// program, or with the operating system default when no program is supplied.
#[tauri::command]
pub async fn open_session_file(
    terminal_id: u32,
    path: String,
    program: Option<String>,
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<(), String> {
    let local_path = state.resolve_session_file_path(terminal_id, &path).await?;
    let selected_program = program
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    tauri_plugin_opener::open_path(local_path, selected_program)
        .map_err(|error| format!("failed to open file with the selected program: {error}"))
}
