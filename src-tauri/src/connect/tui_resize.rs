//! Coalesced full-screen refresh for tmux TUIs after terminal resizes.

use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::connect::registry::TerminalRegistry;
use crate::connect::tmux::TMUX_REPLAY_SCROLLBACK_LINES;
use crate::connect::vt::TerminalVtRegistry;

const TMUX_TUI_RESIZE_MIN_WAIT: Duration = Duration::from_millis(120);
const TMUX_TUI_RESIZE_OUTPUT_QUIET: Duration = Duration::from_millis(80);
const TMUX_TUI_RESIZE_MAX_WAIT: Duration = Duration::from_millis(480);
const TMUX_TUI_RESIZE_POLL_INTERVAL: Duration = Duration::from_millis(20);

pub(crate) fn schedule_tmux_tui_resize_refresh(
    terminal_state: Arc<TerminalRegistry>,
    vt_state: Arc<TerminalVtRegistry>,
    terminal_id: u32,
) {
    let generation = vt_state.begin_resize_generation(terminal_id);
    tauri::async_runtime::spawn(async move {
        let started_at = Instant::now();
        tokio::time::sleep(TMUX_TUI_RESIZE_MIN_WAIT).await;

        loop {
            if !vt_state.is_resize_generation_current(terminal_id, generation) {
                return;
            }
            let has_output_settled = vt_state
                .last_output_at(terminal_id)
                .is_some_and(|output_at| output_at.elapsed() >= TMUX_TUI_RESIZE_OUTPUT_QUIET);
            if has_output_settled || started_at.elapsed() >= TMUX_TUI_RESIZE_MAX_WAIT {
                break;
            }
            tokio::time::sleep(TMUX_TUI_RESIZE_POLL_INTERVAL).await;
        }

        if !vt_state.is_resize_generation_current(terminal_id, generation)
            || !vt_state.is_alternate_screen(terminal_id)
        {
            return;
        }
        let replay = match terminal_state
            .capture_tmux_pane(terminal_id, TMUX_REPLAY_SCROLLBACK_LINES)
            .await
        {
            Ok(replay) => replay,
            Err(error) => {
                tracing::warn!(
                    terminal_id,
                    %error,
                    "failed to capture tmux TUI after resize"
                );
                return;
            }
        };
        if !vt_state.is_resize_generation_current(terminal_id, generation) {
            return;
        }
        if let Err(error) = vt_state.replay_preserving_size(terminal_id, replay.as_bytes()) {
            tracing::warn!(
                terminal_id,
                %error,
                "failed to replay tmux TUI after resize"
            );
        }
    });
}
