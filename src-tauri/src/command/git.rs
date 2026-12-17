use std::sync::Arc;

use tauri::State;

use crate::connect::registry::TerminalRegistry;
use crate::shared::git::GitTreeSnapshot;

/// Read the Git repository associated with a local terminal's launch directory.
#[tauri::command]
pub async fn get_session_git_tree(
    terminal_id: u32,
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<GitTreeSnapshot, String> {
    state.get_session_git_tree(terminal_id).await
}
