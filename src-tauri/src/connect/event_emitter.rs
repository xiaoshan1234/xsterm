//! Event-emission abstraction over the Tauri [`AppHandle`].

use tauri::{AppHandle, Emitter, Manager};

use crate::connect::output::OutputRouter;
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
        if let Err(error) = vt_registry.feed(terminal_id, &bytes) {
            tracing::warn!(terminal_id, %error, "failed to update Rust VT terminal");
        }
        if vt_registry.is_display_owner(terminal_id) {
            return Ok(());
        }
        self.app
            .state::<Arc<OutputRouter>>()
            .send(terminal_id, bytes)
    }
}
