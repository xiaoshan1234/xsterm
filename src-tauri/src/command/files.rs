use std::sync::Arc;

use tauri::State;

use crate::connect::registry::TerminalRegistry;
use crate::shared::files::FileDirectoryListing;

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
