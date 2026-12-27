//! Session registry: the single source of truth for live terminal sessions.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;

use dashmap::{mapref::entry::Entry, DashMap};
use russh_sftp::client::SftpSession;

use crate::connect::event_emitter::EventEmitter;
use crate::connect::files::{
    download_sftp_file, list_local_directory, list_sftp_directory, open_sftp_session,
    resolve_local_file_path, transfer_local_path, transfer_sftp_path,
};
use crate::connect::git::load_local_git_tree;
use crate::connect::local::create_local_terminal;
use crate::connect::ssh::create_ssh_terminal;
use crate::connect::ssh_exec::upload_file_via_ssh;
use crate::connect::terminal::{BoundTerminal, TerminalTransport};
use crate::connect::tmux::TmuxSession;
use crate::feature::logging::terminal_log::TerminalLogRegistry;
use crate::shared::capabilities::CapabilityFlags;
use crate::shared::files::{FileDirectoryListing, FileTransferMode};
use crate::shared::git::GitTreeSnapshot;
use crate::shared::terminal::{
    build_local_image_path, build_remote_image_path, tmux_pane_info, LocalTerminalConfig,
    SplitDirection, SshConfig, TerminalInfo, TerminalKind, TerminalLoggingConfig,
    TmuxSessionConfig,
};

/// Manages the lifecycle of all terminal sessions.
pub(crate) struct TerminalRegistry {
    terminals: DashMap<u32, Arc<BoundTerminal>>,
    sftp_sessions: DashMap<u32, Arc<SftpSession>>,
    next_id: AtomicU32,
    tmux_sessions: DashMap<u32, Arc<TmuxSession>>,
    tmux_identities: DashMap<String, u32>,
    next_controller_id: AtomicU32,
    terminal_logs: Arc<TerminalLogRegistry>,
}

impl TerminalRegistry {
    pub(crate) fn new(terminal_logs: Arc<TerminalLogRegistry>) -> Self {
        Self {
            terminals: DashMap::new(),
            sftp_sessions: DashMap::new(),
            next_id: AtomicU32::new(1),
            tmux_sessions: DashMap::new(),
            tmux_identities: DashMap::new(),
            next_controller_id: AtomicU32::new(1),
            terminal_logs,
        }
    }

    pub(crate) fn terminal_logs(&self) -> Arc<TerminalLogRegistry> {
        Arc::clone(&self.terminal_logs)
    }

    fn start_logging(
        &self,
        terminal_id: u32,
        logging: Option<&TerminalLoggingConfig>,
        session_name: &str,
    ) {
        let config = logging.cloned().unwrap_or_default();
        if let Err(e) = self.terminal_logs.start(terminal_id, &config, session_name) {
            tracing::warn!("failed to start session logging for {terminal_id}: {e}");
        }
    }

    pub(crate) fn create_local(
        &self,
        config: LocalTerminalConfig,
        backend: Arc<dyn EventEmitter>,
        logging: Option<TerminalLoggingConfig>,
    ) -> Result<TerminalInfo, String> {
        let id = self.allocate_terminal_id();
        let session = create_local_terminal(config, backend, id)?;
        let name = session.info.name.clone();
        self.start_logging(id, logging.as_ref(), &name);
        Ok(self.insert_terminal(id, session))
    }

    pub(crate) async fn create_ssh(
        &self,
        config: SshConfig,
        backend: Arc<dyn EventEmitter>,
        logging: Option<TerminalLoggingConfig>,
    ) -> Result<TerminalInfo, String> {
        let id = self.allocate_terminal_id();
        let session = create_ssh_terminal(config, backend, id).await?;
        let name = session.info.name.clone();
        self.start_logging(id, logging.as_ref(), &name);
        Ok(self.insert_terminal(id, session))
    }

    pub(crate) async fn create_tmux(
        &self,
        config: &TmuxSessionConfig,
        backend: Arc<dyn EventEmitter>,
    ) -> Result<TerminalInfo, String> {
        let controller_id = self.allocate_controller_id();
        self.reserve_tmux_identity(config, controller_id)?;
        let controller = match TmuxSession::spawn_new(config, backend, controller_id).await {
            Ok(controller) => controller,
            Err(error) => {
                self.release_tmux_identity(controller_id);
                return Err(error);
            }
        };
        match self
            .register_tmux_controller(config, controller_id, &controller)
            .await
        {
            Ok(info) => Ok(info),
            Err(error) => {
                self.close_tmux_controller(controller_id)?;
                Err(error)
            }
        }
    }

    pub(crate) async fn attach_tmux(
        &self,
        config: &TmuxSessionConfig,
        backend: Arc<dyn EventEmitter>,
    ) -> Result<TerminalInfo, String> {
        let controller_id = self.allocate_controller_id();
        self.reserve_tmux_identity(config, controller_id)?;
        let controller = match TmuxSession::spawn_attach(config, backend, controller_id).await {
            Ok(controller) => controller,
            Err(error) => {
                self.release_tmux_identity(controller_id);
                return Err(error);
            }
        };
        match self
            .register_tmux_controller(config, controller_id, &controller)
            .await
        {
            Ok(info) => Ok(info),
            Err(error) => {
                self.close_tmux_controller(controller_id)?;
                Err(error)
            }
        }
    }

    fn reserve_tmux_identity(
        &self,
        config: &TmuxSessionConfig,
        controller_id: u32,
    ) -> Result<(), String> {
        let Some(identity_key) = config.get_active_session_identity() else {
            return Ok(());
        };
        match self.tmux_identities.entry(identity_key.clone()) {
            Entry::Vacant(entry) => {
                entry.insert(controller_id);
                Ok(())
            }
            Entry::Occupied(mut entry) => {
                let existing_controller_id = *entry.get();
                let is_existing_controller_exited = self
                    .tmux_sessions
                    .get(&existing_controller_id)
                    .is_some_and(|controller| controller.has_exited());
                if !is_existing_controller_exited {
                    return Err(format!(
                        "tmux session {identity_key} is already open (controller {existing_controller_id})"
                    ));
                }
                self.remove_tmux_controller_records(existing_controller_id);
                entry.insert(controller_id);
                Ok(())
            }
        }
    }

    fn release_tmux_identity(&self, controller_id: u32) {
        self.tmux_identities
            .retain(|_, reserved_controller_id| *reserved_controller_id != controller_id);
    }

    async fn register_tmux_controller(
        &self,
        config: &TmuxSessionConfig,
        controller_id: u32,
        controller: &Arc<TmuxSession>,
    ) -> Result<TerminalInfo, String> {
        self.tmux_sessions
            .insert(controller_id, Arc::clone(controller));

        let session_name = controller.session_name();
        let (bootstrap_xsterm_id, _bootstrap_pane_id) = controller.await_first_pane().await?;
        let mut bootstrap_info = None;
        for (pane_id, xsterm_id) in controller.registered_panes() {
            let tmux_window_id = controller.tmux_window_id_for_pane(&pane_id);
            let info = tmux_pane_info(
                xsterm_id,
                controller_id,
                pane_id.clone(),
                session_name
                    .as_deref()
                    .or(config.tmux_session_name.as_deref()),
                config.name.as_deref(),
                false,
                tmux_window_id.as_deref(),
            );
            let inserted = self.insert_tmux_pane(xsterm_id, controller_id, pane_id, info);
            if xsterm_id == bootstrap_xsterm_id {
                bootstrap_info = Some(inserted);
            }
        }

        bootstrap_info.ok_or_else(|| "tmux attach returned no bootstrap pane".to_string())
    }

    pub(crate) async fn capture_tmux_pane(
        &self,
        xsterm_terminal_id: u32,
        lines: i32,
    ) -> Result<String, String> {
        let (controller, pane) = self.tmux_pane_for(xsterm_terminal_id)?;
        controller.capture_pane(&pane, lines).await
    }

    pub(crate) fn close_tmux_controller(&self, controller_id: u32) -> Result<(), String> {
        self.release_tmux_identity(controller_id);
        let Some(controller) = self.remove_tmux_controller_records(controller_id) else {
            return Ok(());
        };
        tokio::spawn(async move {
            let _ = controller.close().await;
        });
        Ok(())
    }

    fn remove_tmux_controller_records(&self, controller_id: u32) -> Option<Arc<TmuxSession>> {
        let controller = self
            .tmux_sessions
            .remove(&controller_id)
            .map(|(_, controller)| controller)?;
        let pane_ids: Vec<u32> = self
            .terminals
            .iter()
            .filter_map(|entry| {
                (entry.value().info.tmux_session_id() == Some(controller_id)).then(|| *entry.key())
            })
            .collect();
        for pane_id in pane_ids {
            self.terminals.remove(&pane_id);
            self.remove_sftp_session(pane_id);
        }
        Some(controller)
    }

    pub(crate) async fn create_tmux_pane(
        &self,
        controller_id: u32,
        parent_xsterm_terminal_id: u32,
        direction: &str,
    ) -> Result<TerminalInfo, String> {
        let direction = SplitDirection::parse(direction)
            .ok_or_else(|| format!("invalid split direction: {direction:?}"))?;
        let controller = self.tmux_controller(controller_id)?;
        let parent_pane = self.tmux_pane_id(parent_xsterm_terminal_id, controller_id)?;
        let (xsterm_id, pane_id, window_id) =
            controller.split_pane(&parent_pane, direction).await?;
        let session_name = controller.session_name();
        let info = tmux_pane_info(
            xsterm_id,
            controller_id,
            pane_id.clone(),
            session_name.as_deref(),
            None,
            false,
            Some(&window_id),
        );
        Ok(self.insert_tmux_pane(xsterm_id, controller_id, pane_id, info))
    }

    pub(crate) fn kill_tmux_pane(&self, xsterm_terminal_id: u32) -> Result<(), String> {
        let (controller, pane) = self.tmux_pane_for(xsterm_terminal_id)?;
        controller.kill_pane(&pane)
    }

    pub(crate) async fn create_tmux_window(
        &self,
        controller_id: u32,
        window_name: Option<&str>,
    ) -> Result<TerminalInfo, String> {
        let controller = self.tmux_controller(controller_id)?;
        let (_xsterm_window_id, tmux_window_id, xsterm_id, pane_id) =
            controller.new_window(window_name).await?;
        let session_name = controller.session_name();
        let info = tmux_pane_info(
            xsterm_id,
            controller_id,
            pane_id.clone(),
            session_name.as_deref(),
            window_name,
            false,
            Some(&tmux_window_id),
        );
        Ok(self.insert_tmux_pane(xsterm_id, controller_id, pane_id, info))
    }

    pub(crate) fn kill_tmux_window(&self, xsterm_window_id: u32) -> Result<(), String> {
        let (controller, tmux_window_id) = self
            .tmux_sessions
            .iter()
            .find_map(|entry| {
                entry
                    .value()
                    .window_bindings()
                    .into_iter()
                    .find(|(_, xid)| *xid == xsterm_window_id)
                    .map(|(tmux_window_id, _)| (Arc::clone(entry.value()), tmux_window_id))
            })
            .ok_or_else(|| {
                format!("xsterm window {xsterm_window_id} is not bound to any tmux controller")
            })?;
        controller.kill_window(&tmux_window_id)
    }

    pub(crate) fn rename_tmux_window(
        &self,
        xsterm_window_id: u32,
        name: &str,
    ) -> Result<(), String> {
        let (controller, tmux_window_id) = self
            .tmux_sessions
            .iter()
            .find_map(|entry| {
                entry
                    .value()
                    .window_bindings()
                    .into_iter()
                    .find(|(_, xid)| *xid == xsterm_window_id)
                    .map(|(tmux_window_id, _)| (Arc::clone(entry.value()), tmux_window_id))
            })
            .ok_or_else(|| {
                format!("xsterm window {xsterm_window_id} is not bound to any tmux controller")
            })?;
        controller.rename_window(&tmux_window_id, name)
    }

    pub(crate) fn get(&self, id: u32) -> Result<Arc<BoundTerminal>, String> {
        self.terminals
            .get(&id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| format!("Terminal {id} not found"))
    }

    pub(crate) async fn write(&self, id: u32, data: &[u8]) -> Result<(), String> {
        self.get(id)?.transport.write(data).await
    }

    pub(crate) async fn resize(&self, id: u32, rows: u16, cols: u16) -> Result<(), String> {
        self.get(id)?.transport.resize(rows, cols).await
    }

    pub(crate) async fn resize_tmux_window(
        &self,
        controller_id: u32,
        cols: u16,
        rows: u16,
    ) -> Result<(), String> {
        let controller = self.tmux_controller(controller_id)?;
        controller.resize_client(cols, rows).await
    }

    pub(crate) async fn upload_image(
        &self,
        id: u32,
        filename: &str,
        data: Vec<u8>,
    ) -> Result<String, String> {
        let session = self.get(id)?;

        // Plain SSH sessions carry the transport config directly.
        if let Some(config) = session.ssh_config.as_ref() {
            let remote_path = build_remote_image_path(filename)?;
            upload_file_via_ssh(config, &remote_path, data).await?;
            return Ok(remote_path);
        }

        // tmux panes carry the SSH config on their controller. Local tmux
        // sessions fall back to a local temp file whose path is typed into the
        // pane, just like a remote upload path.
        if let TerminalTransport::TmuxPane { control, .. } = &session.transport {
            if let Some(config) = control.ssh_config() {
                let remote_path = build_remote_image_path(filename)?;
                upload_file_via_ssh(&config, &remote_path, data).await?;
                return Ok(remote_path);
            }

            let local_path = build_local_image_path(filename)?;
            tokio::fs::write(&local_path, data)
                .await
                .map_err(|e| format!("failed to write pasted image: {e}"))?;
            return Ok(local_path.to_string_lossy().into_owned());
        }

        Err("Image paste is only supported for SSH and tmux sessions".to_string())
    }

    pub(crate) async fn close(&self, id: u32) -> Result<(), String> {
        self.terminal_logs.stop(id);
        let Some((_, session)) = self.terminals.remove(&id) else {
            return Ok(());
        };
        self.remove_sftp_session(id);
        session.transport.close().await
    }

    pub(crate) fn list(&self) -> Vec<TerminalInfo> {
        self.terminals
            .iter()
            .map(|entry| {
                let mut info = entry.value().info.clone();
                info.capabilities = entry.value().capabilities.clone();
                info
            })
            .collect()
    }

    pub(crate) async fn list_session_directory(
        &self,
        id: u32,
        requested_path: Option<&str>,
    ) -> Result<FileDirectoryListing, String> {
        let session = self.get(id)?;
        match &session.info.kind {
            TerminalKind::Local { cwd, .. } => list_local_directory(requested_path, cwd),
            TerminalKind::Ssh { .. } => {
                let config = session
                    .ssh_config
                    .as_ref()
                    .ok_or_else(|| "SSH session has no connection configuration".to_string())?;
                self.list_sftp_directory_for_session(id, config, requested_path)
                    .await
            }
            TerminalKind::TmuxPane { .. } => {
                if let TerminalTransport::TmuxPane { control, .. } = &session.transport {
                    if let Some(config) = control.ssh_config() {
                        return self
                            .list_sftp_directory_for_session(id, &config, requested_path)
                            .await;
                    }
                }
                Err("File browsing is unavailable for local tmux panes".to_string())
            }
            TerminalKind::Wsl { .. } => {
                Err("File browsing is not yet available for WSL sessions".to_string())
            }
        }
    }

    pub(crate) async fn transfer_session_path(
        &self,
        id: u32,
        source_path: &str,
        destination_directory: &str,
        mode: FileTransferMode,
    ) -> Result<(), String> {
        let session = self.get(id)?;
        match &session.info.kind {
            TerminalKind::Local { .. } => {
                transfer_local_path(source_path, destination_directory, mode)
            }
            TerminalKind::Ssh { .. } => {
                let config = session
                    .ssh_config
                    .as_ref()
                    .ok_or_else(|| "SSH session has no connection configuration".to_string())?;
                self.transfer_sftp_path_for_session(
                    id,
                    config,
                    source_path,
                    destination_directory,
                    mode,
                )
                .await
            }
            TerminalKind::TmuxPane { .. } => {
                if let TerminalTransport::TmuxPane { control, .. } = &session.transport {
                    if let Some(config) = control.ssh_config() {
                        return self
                            .transfer_sftp_path_for_session(
                                id,
                                &config,
                                source_path,
                                destination_directory,
                                mode,
                            )
                            .await;
                    }
                }
                Err("File operations are unavailable for local tmux panes".to_string())
            }
            TerminalKind::Wsl { .. } => {
                Err("File operations are not yet available for WSL sessions".to_string())
            }
        }
    }

    pub(crate) async fn get_session_git_tree(&self, id: u32) -> Result<GitTreeSnapshot, String> {
        let session = self.get(id)?;
        match &session.info.kind {
            TerminalKind::Local { cwd, .. } => load_local_git_tree(cwd).await,
            TerminalKind::Ssh { .. } => {
                Err("Git tree is not yet available for remote SSH sessions".to_string())
            }
            TerminalKind::TmuxPane { .. } => {
                Err("Git tree is not yet available for tmux panes".to_string())
            }
            TerminalKind::Wsl { .. } => {
                Err("Git tree is not yet available for WSL sessions".to_string())
            }
        }
    }

    pub(crate) async fn resolve_session_file_path(
        &self,
        id: u32,
        requested_path: &str,
    ) -> Result<PathBuf, String> {
        let session = self.get(id)?;
        match &session.info.kind {
            TerminalKind::Local { cwd, .. } => resolve_local_file_path(requested_path, cwd),
            TerminalKind::Ssh { .. } => {
                let config = session
                    .ssh_config
                    .as_ref()
                    .ok_or_else(|| "SSH session has no connection configuration".to_string())?;
                self.download_sftp_file_for_session(id, config, requested_path)
                    .await
            }
            TerminalKind::TmuxPane { .. } => {
                if let TerminalTransport::TmuxPane { control, .. } = &session.transport {
                    if let Some(config) = control.ssh_config() {
                        return self
                            .download_sftp_file_for_session(id, &config, requested_path)
                            .await;
                    }
                }
                Err("Opening files is unavailable for local tmux panes".to_string())
            }
            TerminalKind::Wsl { .. } => {
                Err("Opening files is not yet available for WSL sessions".to_string())
            }
        }
    }

    async fn list_sftp_directory_for_session(
        &self,
        id: u32,
        config: &SshConfig,
        requested_path: Option<&str>,
    ) -> Result<FileDirectoryListing, String> {
        if let Some(sftp_session) = self
            .sftp_sessions
            .get(&id)
            .map(|entry| Arc::clone(entry.value()))
        {
            if let Ok(listing) = list_sftp_directory(&sftp_session, requested_path).await {
                return Ok(listing);
            }
            self.remove_sftp_session(id);
        }

        let sftp_session = Arc::new(open_sftp_session(config).await?);
        let listing_result = list_sftp_directory(&sftp_session, requested_path).await;
        self.sftp_sessions.insert(id, sftp_session);
        listing_result
    }

    async fn download_sftp_file_for_session(
        &self,
        id: u32,
        config: &SshConfig,
        remote_path: &str,
    ) -> Result<PathBuf, String> {
        if let Some(sftp_session) = self
            .sftp_sessions
            .get(&id)
            .map(|entry| Arc::clone(entry.value()))
        {
            if let Ok(local_path) = download_sftp_file(&sftp_session, remote_path, id).await {
                return Ok(local_path);
            }
            self.remove_sftp_session(id);
        }

        let sftp_session = Arc::new(open_sftp_session(config).await?);
        let local_path = download_sftp_file(&sftp_session, remote_path, id).await?;
        self.sftp_sessions.insert(id, sftp_session);
        Ok(local_path)
    }

    async fn transfer_sftp_path_for_session(
        &self,
        id: u32,
        config: &SshConfig,
        source_path: &str,
        destination_directory: &str,
        mode: FileTransferMode,
    ) -> Result<(), String> {
        let existing_session = self
            .sftp_sessions
            .get(&id)
            .map(|entry| Arc::clone(entry.value()));
        let (sftp_session, is_new) = if let Some(existing_session) = existing_session {
            (existing_session, false)
        } else {
            (Arc::new(open_sftp_session(config).await?), true)
        };
        let result =
            transfer_sftp_path(&sftp_session, source_path, destination_directory, mode).await;
        if result.is_err() {
            if is_new {
                let _ = sftp_session.close().await;
            } else {
                self.remove_sftp_session(id);
            }
        } else if is_new {
            self.sftp_sessions.insert(id, sftp_session);
        }
        result
    }

    fn remove_sftp_session(&self, id: u32) {
        if let Some((_, sftp_session)) = self.sftp_sessions.remove(&id) {
            tokio::spawn(async move {
                let _ = sftp_session.close().await;
            });
        }
    }

    fn insert_terminal(&self, id: u32, session: BoundTerminal) -> TerminalInfo {
        let info = session.info.clone();
        self.terminals.insert(id, Arc::new(session));
        info
    }

    fn insert_tmux_pane(
        &self,
        xsterm_id: u32,
        controller_id: u32,
        pane_id: String,
        mut info: TerminalInfo,
    ) -> TerminalInfo {
        let Some(controller) = self
            .tmux_sessions
            .get(&controller_id)
            .map(|c| c.value().clone())
        else {
            return info;
        };
        info.capabilities = CapabilityFlags::for_tmux();
        info.kind = TerminalKind::TmuxPane {
            session_id: controller_id,
            pane_id: pane_id.clone(),
        };
        let session = BoundTerminal {
            info: info.clone(),
            capabilities: CapabilityFlags::for_tmux(),
            transport: TerminalTransport::TmuxPane {
                control: controller,
                pane_id,
            },
            ssh_config: None,
        };
        self.terminals.insert(xsterm_id, Arc::new(session));
        info
    }

    fn tmux_controller(&self, controller_id: u32) -> Result<Arc<TmuxSession>, String> {
        self.tmux_sessions
            .get(&controller_id)
            .map(|c| c.value().clone())
            .ok_or_else(|| format!("tmux controller {controller_id} is not registered"))
    }

    fn tmux_pane_for(&self, xsterm_id: u32) -> Result<(Arc<TmuxSession>, String), String> {
        let session = self.get(xsterm_id)?;
        let controller_id = session
            .info
            .tmux_session_id()
            .ok_or_else(|| format!("session {xsterm_id} is not a tmux pane session"))?;
        let pane_id = session
            .info
            .tmux_pane_id()
            .map(str::to_string)
            .ok_or_else(|| format!("session {xsterm_id} has no tmux_pane_id"))?;
        let controller = self.tmux_controller(controller_id)?;
        Ok((controller, pane_id))
    }

    fn tmux_pane_id(&self, xsterm_id: u32, controller_id: u32) -> Result<String, String> {
        let session = self.get(xsterm_id)?;
        if session.info.tmux_session_id() != Some(controller_id) {
            return Err(format!(
                "parent session {xsterm_id} belongs to a different controller"
            ));
        }
        session
            .info
            .tmux_pane_id()
            .map(str::to_string)
            .ok_or_else(|| format!("session {xsterm_id} has no tmux_pane_id"))
    }

    fn allocate_terminal_id(&self) -> u32 {
        self.next_id.fetch_add(1, Ordering::Relaxed)
    }

    fn allocate_controller_id(&self) -> u32 {
        self.next_controller_id.fetch_add(1, Ordering::Relaxed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn registry() -> TerminalRegistry {
        let log_dir = std::env::temp_dir().join(format!("xsterm-registry-{}", std::process::id()));
        TerminalRegistry::new(Arc::new(TerminalLogRegistry::new(log_dir)))
    }

    fn wsl_config() -> TmuxSessionConfig {
        TmuxSessionConfig {
            tmux_session_name: Some("work".to_string()),
            transport: Some("wsl".to_string()),
            wsl_distribution: Some("Debian".to_string()),
            ..TmuxSessionConfig::default()
        }
    }

    #[test]
    fn reserve_tmux_identity_with_same_session_returns_err() {
        let registry = registry();
        let config = wsl_config();

        assert!(registry.reserve_tmux_identity(&config, 1).is_ok());
        assert!(registry.reserve_tmux_identity(&config, 2).is_err());
    }

    #[test]
    fn close_tmux_controller_releases_reserved_identity() {
        let registry = registry();
        let config = wsl_config();

        registry.reserve_tmux_identity(&config, 1).unwrap();
        registry.close_tmux_controller(1).unwrap();

        assert!(registry.reserve_tmux_identity(&config, 2).is_ok());
    }
}
