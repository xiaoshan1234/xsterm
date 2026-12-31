//! Framework-independent terminal emulation for the experimental Rust VT surface.
//!
//! Raw terminal bytes are still routed to the legacy xterm.js surface. This
//! registry mirrors those bytes into per-terminal `alacritty_terminal::Term`
//! instances and exposes the visible grid as a compact binary snapshot.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use alacritty_terminal::event::{Event, EventListener};
use alacritty_terminal::grid::{Dimensions, Scroll};
use alacritty_terminal::index::{Column, Line};
use alacritty_terminal::term::cell::{Cell, Flags};
use alacritty_terminal::term::{Config as TermConfig, Term, TermMode};
use alacritty_terminal::vte::ansi::{Color, CursorShape, NamedColor, Processor};
use dashmap::DashMap;
use tauri::ipc::{Channel, InvokeResponseBody};

const SNAPSHOT_MAGIC: &[u8; 4] = b"XVT1";
const SNAPSHOT_VERSION: u16 = 1;
const SNAPSHOT_HEADER_BYTES: usize = 40;
const SNAPSHOT_CELL_BYTES: usize = 14;
const DEFAULT_COLUMNS: u16 = 80;
const DEFAULT_ROWS: u16 = 24;
const DEFAULT_SCROLLBACK_LINES: usize = 20_000;

const COLOR_KIND_NAMED: u32 = 0x0100_0000;
const COLOR_KIND_INDEXED: u32 = 0x0200_0000;
const COLOR_KIND_RGB: u32 = 0x0300_0000;

#[derive(Clone, Copy)]
struct TerminalSize {
    columns: usize,
    screen_lines: usize,
}

impl TerminalSize {
    fn new(columns: u16, rows: u16) -> Self {
        Self {
            columns: usize::from(columns.max(2)),
            screen_lines: usize::from(rows.max(1)),
        }
    }
}

impl Dimensions for TerminalSize {
    fn total_lines(&self) -> usize {
        self.screen_lines
    }

    fn screen_lines(&self) -> usize {
        self.screen_lines
    }

    fn columns(&self) -> usize {
        self.columns
    }
}

#[derive(Default)]
struct PendingVtResponses {
    pty_writes: Mutex<Vec<Vec<u8>>>,
}

impl PendingVtResponses {
    fn take(&self) -> Vec<Vec<u8>> {
        std::mem::take(
            &mut *self
                .pty_writes
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()),
        )
    }
}

#[derive(Clone)]
struct TerminalEventListener {
    responses: Arc<PendingVtResponses>,
}

impl TerminalEventListener {
    fn new() -> (Self, Arc<PendingVtResponses>) {
        let responses = Arc::new(PendingVtResponses::default());
        (
            Self {
                responses: Arc::clone(&responses),
            },
            responses,
        )
    }
}

impl EventListener for TerminalEventListener {
    fn send_event(&self, event: Event) {
        if let Event::PtyWrite(text) = event {
            self.responses
                .pty_writes
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .push(text.into_bytes());
        }
    }
}

struct EmulatorState {
    parser: Processor,
    terminal: Term<TerminalEventListener>,
    responses: Arc<PendingVtResponses>,
    columns: u16,
    rows: u16,
    revision: u64,
}

impl EmulatorState {
    fn new(columns: u16, rows: u16) -> Self {
        let size = TerminalSize::new(columns, rows);
        let config = TermConfig {
            scrolling_history: DEFAULT_SCROLLBACK_LINES,
            ..TermConfig::default()
        };
        let (listener, responses) = TerminalEventListener::new();

        Self {
            parser: Processor::new(),
            terminal: Term::new(config, &size, listener),
            responses,
            columns: size.columns as u16,
            rows: size.screen_lines as u16,
            revision: 0,
        }
    }

    fn advance(&mut self, bytes: &[u8]) -> Vec<Vec<u8>> {
        self.parser.advance(&mut self.terminal, bytes);
        self.revision = self.revision.wrapping_add(1);
        self.responses.take()
    }

    fn resize(&mut self, columns: u16, rows: u16) {
        let size = TerminalSize::new(columns, rows);
        self.terminal.resize(size);
        self.columns = size.columns as u16;
        self.rows = size.screen_lines as u16;
        self.revision = self.revision.wrapping_add(1);
    }

    fn scroll(&mut self, delta: i32) {
        self.terminal.scroll_display(Scroll::Delta(delta));
        self.revision = self.revision.wrapping_add(1);
    }

    fn is_alternate_screen(&self) -> bool {
        self.terminal.mode().contains(TermMode::ALT_SCREEN)
    }

    fn all_text(&self) -> String {
        let grid = self.terminal.grid();
        let columns = grid.columns();
        let last_column = grid.last_column();
        let mut lines: Vec<(String, bool)> = Vec::new();

        for line_index in grid.topmost_line().0..=grid.bottommost_line().0 {
            let row = &grid[Line(line_index)];
            let wrapped = row[last_column].flags.contains(Flags::WRAPLINE);
            let mut text = String::new();
            for column in 0..columns {
                let cell = &row[Column(column)];
                if cell.flags.contains(Flags::WIDE_CHAR_SPACER) {
                    continue;
                }
                text.push(cell.c);
                if let Some(zerowidth) = cell.zerowidth() {
                    text.extend(zerowidth);
                }
            }
            lines.push((text.trim_end_matches(' ').to_string(), wrapped));
        }

        while lines
            .last()
            .is_some_and(|(text, wrapped)| text.is_empty() && !wrapped)
        {
            lines.pop();
        }

        let mut output = String::new();
        for (index, (text, wrapped)) in lines.iter().enumerate() {
            output.push_str(text);
            if index + 1 < lines.len() && !wrapped {
                output.push('\n');
            }
        }
        output
    }

    fn lines(&self) -> Vec<String> {
        let grid = self.terminal.grid();
        let columns = grid.columns();
        let mut lines = Vec::new();
        for line_index in grid.topmost_line().0..=grid.bottommost_line().0 {
            let row = &grid[Line(line_index)];
            let mut text = String::new();
            for column in 0..columns {
                let cell = &row[Column(column)];
                if cell.flags.contains(Flags::WIDE_CHAR_SPACER) {
                    continue;
                }
                text.push(cell.c);
                if let Some(zerowidth) = cell.zerowidth() {
                    text.extend(zerowidth);
                }
            }
            lines.push(text.trim_end_matches(' ').to_string());
        }
        while lines.last().is_some_and(String::is_empty) {
            lines.pop();
        }
        lines
    }

    fn encode_snapshot(&self) -> Vec<u8> {
        let content = self.terminal.renderable_content();
        let grid = self.terminal.grid();
        let columns = grid.columns();
        let rows = grid.screen_lines();
        let history_size = grid.history_size();
        let display_offset = content.display_offset;
        let cursor_shape = cursor_shape_code(content.cursor.shape);
        let cursor_column = content.cursor.point.column.0;
        let cursor_line = content.cursor.point.line.0;
        let is_cursor_visible = display_offset == 0
            && cursor_shape != cursor_shape_code(CursorShape::Hidden)
            && cursor_line >= 0
            && (cursor_line as usize) < rows
            && cursor_column < columns;
        let cursor_row = u16::try_from(cursor_line).unwrap_or(u16::MAX);
        let cursor_column = u16::try_from(cursor_column).unwrap_or(0);

        let cell_count = columns.saturating_mul(rows);
        let mut frame = Vec::with_capacity(
            SNAPSHOT_HEADER_BYTES + cell_count.saturating_mul(SNAPSHOT_CELL_BYTES),
        );
        frame.extend_from_slice(SNAPSHOT_MAGIC);
        frame.extend_from_slice(&SNAPSHOT_VERSION.to_le_bytes());
        frame.extend_from_slice(&to_u16(columns).to_le_bytes());
        frame.extend_from_slice(&to_u16(rows).to_le_bytes());
        frame.extend_from_slice(&cursor_column.to_le_bytes());
        frame.extend_from_slice(&cursor_row.to_le_bytes());
        frame.extend_from_slice(&content.mode.bits().to_le_bytes());
        frame.extend_from_slice(&to_u32(display_offset).to_le_bytes());
        frame.extend_from_slice(&to_u32(history_size).to_le_bytes());
        frame.push(u8::from(is_cursor_visible));
        frame.push(cursor_shape);
        frame.extend_from_slice(&self.revision.to_le_bytes());
        frame.extend_from_slice(&0u32.to_le_bytes());

        let mut encoded_cells = 0usize;
        for indexed in content.display_iter.take(cell_count) {
            encode_cell(&mut frame, &indexed.cell);
            encoded_cells += 1;
        }

        while encoded_cells < cell_count {
            encode_default_cell(&mut frame);
            encoded_cells += 1;
        }

        debug_assert_eq!(
            frame.len(),
            SNAPSHOT_HEADER_BYTES + cell_count * SNAPSHOT_CELL_BYTES
        );
        frame
    }
}

#[derive(Default)]
struct SubscriptionState {
    subscription_id: u64,
    channel: Option<Channel<InvokeResponseBody>>,
    has_display_owner: bool,
}

struct VtSession {
    emulator: Mutex<EmulatorState>,
    subscription: Mutex<SubscriptionState>,
    resize_generation: AtomicU64,
    last_output_at: Mutex<Instant>,
}

impl VtSession {
    fn new() -> Self {
        Self {
            emulator: Mutex::new(EmulatorState::new(DEFAULT_COLUMNS, DEFAULT_ROWS)),
            subscription: Mutex::new(SubscriptionState::default()),
            resize_generation: AtomicU64::new(0),
            last_output_at: Mutex::new(Instant::now()),
        }
    }

    fn mark_output(&self) {
        *self
            .last_output_at
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Instant::now();
    }

    fn has_subscriber(&self) -> bool {
        self.subscription
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .channel
            .is_some()
    }

    fn send_frame(&self, frame: Vec<u8>) -> Result<(), String> {
        let subscription = self
            .subscription
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(channel) = subscription.channel.as_ref() else {
            return Ok(());
        };
        channel
            .send(InvokeResponseBody::Raw(frame))
            .map_err(|error| error.to_string())
    }

    fn publish_snapshot(&self) -> Result<(), String> {
        if !self.has_subscriber() {
            return Ok(());
        }
        let frame = self
            .emulator
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .encode_snapshot();
        self.send_frame(frame)
    }
}

/// Experimental per-terminal Rust VT registry.
#[derive(Default)]
pub(crate) struct TerminalVtRegistry {
    sessions: DashMap<u32, Arc<VtSession>>,
    next_subscription_id: AtomicU64,
}

impl TerminalVtRegistry {
    fn get_or_create(&self, terminal_id: u32) -> Arc<VtSession> {
        self.sessions
            .entry(terminal_id)
            .or_insert_with(|| Arc::new(VtSession::new()))
            .clone()
    }

    /// Feed raw PTY output into the terminal's authoritative Rust screen.
    pub(crate) fn feed(&self, terminal_id: u32, bytes: &[u8]) -> Result<Vec<Vec<u8>>, String> {
        let session = self.get_or_create(terminal_id);
        session.mark_output();
        let responses = session
            .emulator
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .advance(bytes);
        session.publish_snapshot()?;
        Ok(responses)
    }

    /// Replace a terminal's screen with a pane replay sized to the source
    /// terminal. Used when tmux attaches, since control mode does not resend
    /// the existing panes' screens.
    pub(crate) fn replay(
        &self,
        terminal_id: u32,
        columns: u16,
        rows: u16,
        bytes: &[u8],
    ) -> Result<(), String> {
        self.replace_replay(terminal_id, Some((columns, rows)), bytes)
    }

    /// Replace the screen contents while preserving the current emulated
    /// dimensions. Used by an explicit TUI refresh.
    pub(crate) fn replay_preserving_size(
        &self,
        terminal_id: u32,
        bytes: &[u8],
    ) -> Result<(), String> {
        self.replace_replay(terminal_id, None, bytes)
    }

    fn replace_replay(
        &self,
        terminal_id: u32,
        dimensions: Option<(u16, u16)>,
        bytes: &[u8],
    ) -> Result<(), String> {
        let session = self.get_or_create(terminal_id);
        {
            let mut emulator = session
                .emulator
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let (columns, rows) = dimensions.unwrap_or((emulator.columns, emulator.rows));
            let revision = emulator.revision;
            *emulator = EmulatorState::new(columns, rows);
            emulator.revision = revision;
            emulator.advance(bytes);
        }
        session.publish_snapshot()
    }

    /// Resize the Rust terminal grid after the matching PTY resize succeeds.
    pub(crate) fn resize(&self, terminal_id: u32, columns: u16, rows: u16) -> Result<(), String> {
        let session = self.get_or_create(terminal_id);
        session
            .emulator
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .resize(columns, rows);
        session.publish_snapshot()
    }

    /// Invalidate older resize refresh tasks and return the latest generation.
    pub(crate) fn begin_resize_generation(&self, terminal_id: u32) -> u64 {
        self.get_or_create(terminal_id)
            .resize_generation
            .fetch_add(1, Ordering::SeqCst)
            .wrapping_add(1)
    }

    /// Commit a resize snapshot only when no newer resize has superseded it.
    pub(crate) fn is_resize_generation_current(&self, terminal_id: u32, generation: u64) -> bool {
        self.sessions
            .get(&terminal_id)
            .is_some_and(|session| session.resize_generation.load(Ordering::SeqCst) == generation)
    }

    pub(crate) fn last_output_at(&self, terminal_id: u32) -> Option<Instant> {
        self.sessions.get(&terminal_id).map(|session| {
            *session
                .last_output_at
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
        })
    }

    pub(crate) fn is_alternate_screen(&self, terminal_id: u32) -> bool {
        self.sessions.get(&terminal_id).is_some_and(|session| {
            session
                .emulator
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .is_alternate_screen()
        })
    }

    /// Scroll the visible terminal viewport by a relative number of lines.
    pub(crate) fn scroll(&self, terminal_id: u32, delta: i32) -> Result<(), String> {
        let session = self.get_or_create(terminal_id);
        session
            .emulator
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .scroll(delta);
        session.publish_snapshot()
    }

    /// Return the complete normal-screen session text, including scrollback.
    pub(crate) fn all_text(&self, terminal_id: u32) -> Result<String, String> {
        let session = self.get_or_create(terminal_id);
        let text = session
            .emulator
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .all_text();
        Ok(text)
    }

    /// Return physical grid lines for session-wide search.
    pub(crate) fn lines(&self, terminal_id: u32) -> Result<Vec<String>, String> {
        let session = self.get_or_create(terminal_id);
        let lines = session
            .emulator
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .lines();
        Ok(lines)
    }

    /// Send the current screen to the subscribed frontend without changing it.
    pub(crate) fn refresh(&self, terminal_id: u32) -> Result<(), String> {
        self.get_or_create(terminal_id).publish_snapshot()
    }

    /// Bind a binary snapshot channel to a terminal.
    pub(crate) fn subscribe(&self, terminal_id: u32, channel: Channel<InvokeResponseBody>) -> u64 {
        let subscription_id = self.next_subscription_id.fetch_add(1, Ordering::Relaxed);
        let session = self.get_or_create(terminal_id);
        {
            let mut subscription = session
                .subscription
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            subscription.subscription_id = subscription_id;
            subscription.channel = Some(channel);
            subscription.has_display_owner = true;
        }
        let _ = session.publish_snapshot();
        subscription_id
    }

    /// Remove a subscription only when it still belongs to the caller.
    pub(crate) fn unsubscribe(&self, terminal_id: u32, subscription_id: u64) {
        let Some(session) = self.sessions.get(&terminal_id).map(|entry| entry.clone()) else {
            return;
        };
        let mut subscription = session
            .subscription
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if subscription.subscription_id == subscription_id {
            subscription.subscription_id = 0;
            subscription.channel = None;
        }
    }

    /// Drop all terminal state when its transport closes.
    pub(crate) fn remove(&self, terminal_id: u32) {
        self.sessions.remove(&terminal_id);
    }

    /// Return whether this terminal has switched from raw output replay to the
    /// Rust VT snapshot protocol.
    pub(crate) fn is_display_owner(&self, terminal_id: u32) -> bool {
        self.sessions
            .get(&terminal_id)
            .map(|session| {
                session
                    .subscription
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner())
                    .has_display_owner
            })
            .unwrap_or(false)
    }
}

fn encode_cell(frame: &mut Vec<u8>, cell: &Cell) {
    frame.extend_from_slice(&(cell.c as u32).to_le_bytes());
    frame.extend_from_slice(&encode_color(cell.fg).to_le_bytes());
    frame.extend_from_slice(&encode_color(cell.bg).to_le_bytes());
    frame.extend_from_slice(&cell.flags.bits().to_le_bytes());
}

fn encode_default_cell(frame: &mut Vec<u8>) {
    frame.extend_from_slice(&(b' ' as u32).to_le_bytes());
    frame.extend_from_slice(&encode_color(Color::Named(NamedColor::Foreground)).to_le_bytes());
    frame.extend_from_slice(&encode_color(Color::Named(NamedColor::Background)).to_le_bytes());
    frame.extend_from_slice(&0u16.to_le_bytes());
}

fn encode_color(color: Color) -> u32 {
    match color {
        Color::Named(named) => COLOR_KIND_NAMED | named as u32,
        Color::Indexed(index) => COLOR_KIND_INDEXED | u32::from(index),
        Color::Spec(rgb) => {
            COLOR_KIND_RGB | (u32::from(rgb.r) << 16) | (u32::from(rgb.g) << 8) | u32::from(rgb.b)
        }
    }
}

fn cursor_shape_code(shape: CursorShape) -> u8 {
    match shape {
        CursorShape::Block => 0,
        CursorShape::Underline => 1,
        CursorShape::Beam => 2,
        CursorShape::HollowBlock => 3,
        CursorShape::Hidden => 4,
    }
}

fn to_u16(value: usize) -> u16 {
    u16::try_from(value).unwrap_or(u16::MAX)
}

fn to_u32(value: usize) -> u32 {
    u32::try_from(value).unwrap_or(u32::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot_after(bytes: &[u8]) -> Vec<u8> {
        let registry = TerminalVtRegistry::default();
        registry.feed(1, bytes).expect("feed terminal");
        registry
            .get_or_create(1)
            .emulator
            .lock()
            .unwrap()
            .encode_snapshot()
    }

    fn cell_at(frame: &[u8], columns: usize, row: usize, column: usize) -> &[u8] {
        let offset = SNAPSHOT_HEADER_BYTES + (row * columns + column) * SNAPSHOT_CELL_BYTES;
        &frame[offset..offset + SNAPSHOT_CELL_BYTES]
    }

    #[test]
    fn plain_text_is_encoded_row_major() {
        let frame = snapshot_after(b"hello");
        assert_eq!(&frame[..4], SNAPSHOT_MAGIC);
        let cell = cell_at(&frame, 80, 0, 0);
        assert_eq!(
            u32::from_le_bytes(cell[..4].try_into().unwrap()),
            b'h' as u32
        );
    }

    #[test]
    fn alternate_screen_cursor_and_mouse_modes_are_encoded() {
        let frame = snapshot_after(b"\x1b[?1049h\x1b[?1003h\x1b[?1006h\x1b[?1hvisible");
        let mode_bits = u32::from_le_bytes(frame[14..18].try_into().unwrap());
        assert_ne!(mode_bits & (1 << 12), 0);
        assert_ne!(mode_bits & (1 << 1), 0);
        assert_ne!(mode_bits & (1 << 6), 0);
        assert_ne!(mode_bits & (1 << 5), 0);
        let cell = cell_at(&frame, 80, 0, 0);
        assert_eq!(
            u32::from_le_bytes(cell[..4].try_into().unwrap()),
            b'v' as u32
        );
    }

    #[test]
    fn device_attribute_and_cursor_position_queries_emit_pty_replies() {
        let registry = TerminalVtRegistry::default();

        let da_replies = registry
            .feed(1, b"\x1b[c")
            .expect("feed device attribute query");
        assert_eq!(da_replies, vec![b"\x1b[?6c".to_vec()]);

        let dsr_replies = registry
            .feed(1, b"\x1b[6n")
            .expect("feed device status query");
        assert_eq!(dsr_replies, vec![b"\x1b[1;1R".to_vec()]);
    }

    #[test]
    fn all_text_includes_scrollback_and_preserves_wrapped_lines() {
        let registry = TerminalVtRegistry::default();
        let mut bytes = Vec::new();
        for line in 0..30 {
            bytes.extend_from_slice(format!("line-{line}\r\n").as_bytes());
        }
        bytes.extend_from_slice(b"wrapped ");
        bytes.extend(std::iter::repeat_n(b'x', 80));

        registry.feed(1, &bytes).expect("feed scrollback");
        let text = registry.all_text(1).expect("read all text");

        assert!(text.contains("line-0"));
        assert!(text.contains("line-29"));
        assert!(text.contains("wrapped "));
        assert!(!text.contains("wrapped \n"));
    }

    #[test]
    fn physical_lines_include_scrollback_for_search() {
        let registry = TerminalVtRegistry::default();
        let mut bytes = Vec::new();
        for line in 0..30 {
            bytes.extend_from_slice(format!("line-{line}\r\n").as_bytes());
        }

        registry.feed(1, &bytes).expect("feed scrollback");
        let lines = registry.lines(1).expect("read session lines");

        assert_eq!(lines.len(), 30);
        assert_eq!(lines[0], "line-0");
        assert_eq!(lines[29], "line-29");
    }

    #[test]
    fn replay_replaces_the_screen_at_the_requested_size() {
        let registry = TerminalVtRegistry::default();
        registry
            .feed(1, b"stale output")
            .expect("feed stale output");
        let revision_before = registry.get_or_create(1).emulator.lock().unwrap().revision;

        registry
            .replay(1, 120, 40, b"fresh\r\nscreen")
            .expect("replay pane");

        let session = registry.get_or_create(1);
        let emulator = session.emulator.lock().unwrap();
        let frame = emulator.encode_snapshot();
        let columns = u16::from_le_bytes(frame[6..8].try_into().unwrap());
        let rows = u16::from_le_bytes(frame[8..10].try_into().unwrap());
        let revision_after = u64::from_le_bytes(frame[28..36].try_into().unwrap());
        assert_eq!(columns, 120);
        assert_eq!(rows, 40);
        assert_eq!(revision_after, revision_before.wrapping_add(1));
        assert!(emulator.all_text().contains("fresh"));
        assert!(!emulator.all_text().contains("stale"));
    }

    #[test]
    fn replay_preserving_size_keeps_the_current_grid_dimensions() {
        let registry = TerminalVtRegistry::default();
        registry.replay(1, 100, 30, b"old").expect("initial replay");
        registry
            .replay_preserving_size(1, b"new")
            .expect("refresh replay");

        let session = registry.get_or_create(1);
        let emulator = session.emulator.lock().unwrap();
        assert_eq!(emulator.columns, 100);
        assert_eq!(emulator.rows, 30);
        assert!(emulator.all_text().contains("new"));
    }

    #[test]
    fn newer_resize_generation_invalidates_older_refresh() {
        let registry = TerminalVtRegistry::default();
        let first = registry.begin_resize_generation(1);
        assert!(registry.is_resize_generation_current(1, first));

        let second = registry.begin_resize_generation(1);
        assert_ne!(first, second);
        assert!(!registry.is_resize_generation_current(1, first));
        assert!(registry.is_resize_generation_current(1, second));
    }
}
