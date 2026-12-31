use std::sync::Arc;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::connect::event_emitter::{EventEmitter, TauriEventEmitter};
use crate::connect::output::OutputRouter;
use crate::connect::registry::TerminalRegistry;
use crate::connect::tmux::TMUX_REPLAY_SCROLLBACK_LINES;
use crate::connect::tui_resize::schedule_tmux_tui_resize_refresh;
use crate::connect::vt::TerminalVtRegistry;
use crate::feature::logging::terminal_log::TerminalLoggingBackend;
use crate::shared::terminal::{
    LocalTerminalConfig, SshConfig, TerminalInfo, TerminalLoggingConfig,
};

const MAX_WRITE_PAYLOAD_BYTES: usize = 1024 * 1024;

/// Create a new local shell session.
#[tauri::command]
pub async fn create_local_terminal(
    config: LocalTerminalConfig,
    logging: Option<TerminalLoggingConfig>,
    state: State<'_, Arc<TerminalRegistry>>,
    app: AppHandle,
) -> Result<TerminalInfo, String> {
    tracing::info!("Creating local session");
    let inner: Arc<dyn EventEmitter> = Arc::new(TauriEventEmitter::new(app));
    let backend: Arc<dyn EventEmitter> =
        Arc::new(TerminalLoggingBackend::new(inner, state.terminal_logs()));
    state
        .create_local(config, backend, logging)
        .inspect(|info| {
            tracing::info!("Local session created: id={}", info.id);
        })
}

/// Create a new SSH session.
#[tauri::command]
pub async fn create_ssh_terminal(
    config: SshConfig,
    logging: Option<TerminalLoggingConfig>,
    state: State<'_, Arc<TerminalRegistry>>,
    app: AppHandle,
) -> Result<TerminalInfo, String> {
    tracing::info!(
        "Creating SSH session: {}@{}:{}",
        config.username,
        config.host,
        config.port
    );
    let inner: Arc<dyn EventEmitter> = Arc::new(TauriEventEmitter::new(app));
    let backend: Arc<dyn EventEmitter> =
        Arc::new(TerminalLoggingBackend::new(inner, state.terminal_logs()));
    state
        .create_ssh(config, backend, logging)
        .await
        .inspect(|info| {
            tracing::info!("SSH session created: id={}", info.id);
        })
}

/// Write input data to an existing session.
///
/// Hot path for terminal input — including the paste pipeline. With Perf 004
/// (DashMap-backed registry) this no longer takes any global lock: the
/// payload size guard runs first, then `state.write` looks up the session
/// by id via `DashMap::get` and dispatches to the backend's
/// `write(&self, data)`.
#[tauri::command]
pub async fn write_terminal(
    terminal_id: u32,
    data: Vec<u8>,
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<(), String> {
    if data.len() > MAX_WRITE_PAYLOAD_BYTES {
        return Err(format!(
            "write payload too large: {} bytes (max {})",
            data.len(),
            MAX_WRITE_PAYLOAD_BYTES
        ));
    }
    state.write(terminal_id, &data).await
}

/// Bind a frontend channel to a session's raw output stream.
///
/// The frontend creates a Tauri `Channel` and passes it here; the output
/// forwarder then pushes raw bytes through it instead of emitting a JSON
/// byte-array event. A subsequent subscribe for the same session replaces the
/// previous channel. Returns a subscription id the frontend passes back when
/// unsubscribing so a stale unsubscribe cannot evict a newer subscription.
#[tauri::command]
pub fn subscribe_terminal_output(
    terminal_id: u32,
    channel: Channel<InvokeResponseBody>,
    state: State<'_, Arc<OutputRouter>>,
) -> Result<u64, String> {
    Ok(state.subscribe(terminal_id, channel))
}

/// Forget the channel bound to a session (frontend unmount / session close).
#[tauri::command]
pub fn unsubscribe_terminal_output(
    terminal_id: u32,
    subscription_id: u64,
    state: State<'_, Arc<OutputRouter>>,
) -> Result<(), String> {
    state.unsubscribe(terminal_id, subscription_id);
    Ok(())
}

/// Bind the experimental Rust VT renderer to a binary display channel.
#[tauri::command]
pub fn subscribe_vt_display(
    terminal_id: u32,
    channel: Channel<InvokeResponseBody>,
    state: State<'_, Arc<TerminalVtRegistry>>,
    output_state: State<'_, Arc<OutputRouter>>,
) -> Result<u64, String> {
    let subscription_id = state.subscribe(terminal_id, channel);
    output_state.release(terminal_id);
    Ok(subscription_id)
}

/// Forget a Rust VT display subscription when the surface unmounts.
#[tauri::command]
pub fn unsubscribe_vt_display(
    terminal_id: u32,
    subscription_id: u64,
    state: State<'_, Arc<TerminalVtRegistry>>,
) {
    state.unsubscribe(terminal_id, subscription_id);
}

/// Re-send the current Rust VT screen without changing terminal state.
#[tauri::command]
pub async fn refresh_vt_display(
    terminal_id: u32,
    terminal_state: State<'_, Arc<TerminalRegistry>>,
    vt_state: State<'_, Arc<TerminalVtRegistry>>,
) -> Result<(), String> {
    if let Ok(terminal) = terminal_state.get(terminal_id) {
        if terminal.info.tmux_session_id().is_some() {
            let replay = terminal_state
                .capture_tmux_pane(terminal_id, TMUX_REPLAY_SCROLLBACK_LINES)
                .await?;
            return vt_state.replay_preserving_size(terminal_id, replay.as_bytes());
        }
    }
    vt_state.refresh(terminal_id)
}

/// Scroll the visible Rust VT viewport by a relative number of lines.
#[tauri::command]
pub fn scroll_vt_display(
    terminal_id: u32,
    delta: i32,
    state: State<'_, Arc<TerminalVtRegistry>>,
) -> Result<(), String> {
    state.scroll(terminal_id, delta)
}

/// Return the complete normal-screen session text, including scrollback.
#[tauri::command]
pub fn get_vt_display_text(
    terminal_id: u32,
    state: State<'_, Arc<TerminalVtRegistry>>,
) -> Result<String, String> {
    state.all_text(terminal_id)
}

/// Return physical grid lines for session-wide search.
#[tauri::command]
pub fn get_vt_display_lines(
    terminal_id: u32,
    state: State<'_, Arc<TerminalVtRegistry>>,
) -> Result<Vec<String>, String> {
    state.lines(terminal_id)
}

/// Resize the PTY of an existing session.
#[tauri::command]
pub async fn resize_terminal(
    terminal_id: u32,
    rows: u16,
    cols: u16,
    state: State<'_, Arc<TerminalRegistry>>,
    vt_state: State<'_, Arc<TerminalVtRegistry>>,
) -> Result<(), String> {
    let is_tmux = state
        .get(terminal_id)
        .is_ok_and(|terminal| terminal.info.tmux_session_id().is_some());
    state.resize(terminal_id, rows, cols).await?;
    vt_state.resize(terminal_id, cols, rows)?;
    if is_tmux {
        schedule_tmux_tui_resize_refresh(
            Arc::clone(state.inner()),
            Arc::clone(vt_state.inner()),
            terminal_id,
        );
    }
    Ok(())
}

/// Close an existing session.
#[tauri::command]
pub async fn close_terminal(
    terminal_id: u32,
    state: State<'_, Arc<TerminalRegistry>>,
    vt_state: State<'_, Arc<TerminalVtRegistry>>,
) -> Result<(), String> {
    tracing::info!("Closing session: id={}", terminal_id);
    let result = state.close(terminal_id).await;
    vt_state.remove(terminal_id);
    result
}

/// List metadata for all active sessions.
#[tauri::command]
pub fn list_terminals(
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<Vec<TerminalInfo>, String> {
    Ok(state.list())
}

/// Upload an image file to the SSH server for the given session and return the
/// remote path where it was stored.
#[tauri::command]
pub async fn upload_image_to_ssh_terminal(
    terminal_id: u32,
    filename: String,
    data: Vec<u8>,
    state: State<'_, Arc<TerminalRegistry>>,
) -> Result<String, String> {
    state.upload_image(terminal_id, &filename, data).await
}
