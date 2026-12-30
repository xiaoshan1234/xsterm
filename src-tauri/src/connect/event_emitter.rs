//! Event-emission abstraction over the Tauri [`AppHandle`].

use tauri::{AppHandle, Emitter, Manager};

use crate::connect::output::OutputRouter;
use crate::connect::registry::TerminalRegistry;
use crate::connect::vt::TerminalVtRegistry;
use crate::shared::error::StringError;

use std::sync::Arc;

/// Emits events to the frontend without coupling callers to Tauri directly.
pub trait EventEmitter: Send + Sync {
    /// Emit an event with a pre-built JSON payload.
    fn emit(&self, event: &str, payload: &serde_json::Value) -> Result<(), String>;

    /// Push raw output bytes for a session through its frontend channel.
    ///
    /// Unlike [`EventEmitter::emit`] this bypasses JSON entirely; the payload is
    /// delivered as binary to the WebView.
    fn emit_bytes(&self, terminal_id: u32, bytes: Vec<u8>) -> Result<(), String>;
}

/// Tauri-based implementation of [`EventEmitter`].
#[derive(Clone)]
pub struct TauriEventEmitter {
    app: Arc<AppHandle>,
}

impl TauriEventEmitter {
    /// Wrap a Tauri [`AppHandle`] as an [`EventEmitter`].
    pub(crate) fn new(app: AppHandle) -> Self {
        Self { app: Arc::new(app) }
    }
}

impl EventEmitter for TauriEventEmitter {
    fn emit(&self, event: &str, payload: &serde_json::Value) -> Result<(), String> {
        self.app.emit(event, payload.clone()).map_err_string()
    }

    fn emit_bytes(&self, terminal_id: u32, bytes: Vec<u8>) -> Result<(), String> {
        let vt_registry = self.app.state::<Arc<TerminalVtRegistry>>();
        let is_display_owner = vt_registry.is_display_owner(terminal_id);
        match vt_registry.feed(terminal_id, &bytes) {
            Ok(responses) if is_display_owner && !responses.is_empty() => {
                let terminal_registry =
                    Arc::clone(self.app.state::<Arc<TerminalRegistry>>().inner());
                let should_reply = terminal_registry
                    .get(terminal_id)
                    .map(|terminal| terminal.info.tmux_session_id().is_none())
                    .unwrap_or(false);
                if should_reply {
                    tauri::async_runtime::spawn(async move {
                        for response in responses {
                            if let Err(error) =
                                terminal_registry.write(terminal_id, &response).await
                            {
                                tracing::warn!(
                                    terminal_id,
                                    %error,
                                    "failed to write Rust VT terminal response"
                                );
                            }
                        }
                    });
                }
            }
            Ok(_) => {}
            Err(error) => {
                tracing::warn!(terminal_id, %error, "failed to update Rust VT terminal");
            }
        }
        if is_display_owner {
            return Ok(());
        }
        self.app
            .state::<Arc<OutputRouter>>()
            .send(terminal_id, bytes)
    }
}
