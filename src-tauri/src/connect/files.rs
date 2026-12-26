use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use russh_sftp::client::SftpSession;
use russh_sftp::protocol::FileAttributes;
use tokio::io::AsyncWriteExt;

use crate::connect::ssh_exec::connect_authenticated_ssh;
use crate::shared::files::{FileBrowserEntry, FileBrowserProtocol, FileDirectoryListing};
use crate::shared::terminal::SshConfig;

const MAX_DIRECTORY_ENTRIES: usize = 5_000;
const OPEN_FILE_CACHE_DIRECTORY: &str = "xsterm-opened-files";
const OPEN_FILE_CACHE_MAX_AGE: Duration = Duration::from_secs(7 * 24 * 60 * 60);

pub(crate) fn list_local_directory(
    requested_path: Option<&str>,
    fallback_path: &str,
) -> Result<FileDirectoryListing, String> {
    let selected_path = requested_path
        .filter(|path| !path.trim().is_empty())
        .unwrap_or(fallback_path);
    let directory_path = PathBuf::from(selected_path);
    let resolved_path = std::fs::canonicalize(&directory_path)
        .map_err(|error| format!("failed to open local directory {selected_path}: {error}"))?;
    let metadata = std::fs::metadata(&resolved_path)
        .map_err(|error| format!("failed to inspect local directory {selected_path}: {error}"))?;
    if !metadata.is_dir() {
        return Err(format!("not a directory: {selected_path}"));
    }

    let mut entry_list = Vec::new();
    let mut is_truncated = false;
    let read_directory = std::fs::read_dir(&resolved_path)
        .map_err(|error| format!("failed to read local directory {selected_path}: {error}"))?;
    for entry_result in read_directory {
        if entry_list.len() >= MAX_DIRECTORY_ENTRIES {
            is_truncated = true;
            break;
        }
        let Ok(entry) = entry_result else {
            continue;
        };
        let Ok(file_metadata) = entry.metadata() else {
            continue;
        };
        let entry_path = entry.path();
        entry_list.push(FileBrowserEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            path: entry_path.to_string_lossy().into_owned(),
            is_directory: file_metadata.is_dir(),
            size: file_metadata.is_file().then_some(file_metadata.len()),
            modified_at: file_metadata
                .modified()
                .ok()
                .and_then(system_time_to_millis),
        });
    }
    sort_entries(&mut entry_list);

    Ok(FileDirectoryListing {
        path: resolved_path.to_string_lossy().into_owned(),
        parent_path: resolved_path
            .parent()
            .map(|parent| parent.to_string_lossy().into_owned()),
        protocol: FileBrowserProtocol::Local,
        entries: entry_list,
        is_truncated,
    })
}

pub(crate) async fn open_sftp_session(config: &SshConfig) -> Result<SftpSession, String> {
    let handle = connect_authenticated_ssh(config).await?;
    let channel = handle
        .channel_open_session()
        .await
        .map_err(|error| format!("failed to open SFTP session channel: {error}"))?;
    channel
        .request_subsystem(true, "sftp")
        .await
        .map_err(|error| format!("failed to start the SFTP subsystem: {error}"))?;
    SftpSession::new(channel.into_stream())
        .await
        .map_err(|error| format!("failed to initialize SFTP: {error}"))
}

pub(crate) async fn list_sftp_directory(
    sftp: &SftpSession,
    requested_path: Option<&str>,
) -> Result<FileDirectoryListing, String> {
    let selected_path = requested_path
        .filter(|path| !path.trim().is_empty())
        .unwrap_or(".");
    let resolved_path = sftp
        .canonicalize(selected_path)
        .await
        .map_err(|error| format!("failed to resolve remote directory {selected_path}: {error}"))?;

    let mut entry_list = Vec::new();
    let mut is_truncated = false;
    let read_directory = sftp
        .read_dir(&resolved_path)
        .await
        .map_err(|error| format!("failed to read remote directory {resolved_path}: {error}"))?;
    for entry in read_directory {
        if entry_list.len() >= MAX_DIRECTORY_ENTRIES {
            is_truncated = true;
            break;
        }
        let name = entry.file_name();
        let path = entry.path();
        let entry_metadata = entry.metadata();
        let metadata = if should_resolve_sftp_entry_metadata(&entry_metadata) {
            sftp.metadata(&path).await.unwrap_or(entry_metadata)
        } else {
            entry_metadata
        };
        entry_list.push(FileBrowserEntry {
            name,
            path,
            is_directory: metadata.is_dir(),
            size: metadata.is_regular().then_some(metadata.len()),
            modified_at: metadata.modified().ok().and_then(system_time_to_millis),
        });
    }
    sort_entries(&mut entry_list);

    Ok(FileDirectoryListing {
        parent_path: remote_parent_path(&resolved_path),
        path: resolved_path,
        protocol: FileBrowserProtocol::Sftp,
        entries: entry_list,
        is_truncated,
    })
}

fn should_resolve_sftp_entry_metadata(metadata: &FileAttributes) -> bool {
    !metadata.is_dir() && !metadata.is_regular()
}

pub(crate) fn resolve_local_file_path(
    requested_path: &str,
    fallback_directory: &str,
) -> Result<PathBuf, String> {
    let candidate = Path::new(requested_path);
    let selected_path = if candidate.is_absolute() {
        candidate.to_path_buf()
    } else {
        Path::new(fallback_directory).join(candidate)
    };
    let resolved_path = std::fs::canonicalize(&selected_path)
        .map_err(|error| format!("failed to open file {requested_path}: {error}"))?;
    let metadata = std::fs::metadata(&resolved_path)
        .map_err(|error| format!("failed to inspect file {requested_path}: {error}"))?;
    if !metadata.is_file() {
        return Err(format!("not a file: {requested_path}"));
    }
    Ok(resolved_path)
}

pub(crate) async fn download_sftp_file(
    sftp: &SftpSession,
    remote_path: &str,
    terminal_id: u32,
) -> Result<PathBuf, String> {
    let resolved_path = sftp
        .canonicalize(remote_path)
        .await
        .map_err(|error| format!("failed to resolve remote file {remote_path}: {error}"))?;
    let metadata = sftp
        .metadata(&resolved_path)
        .await
        .map_err(|error| format!("failed to inspect remote file {remote_path}: {error}"))?;
    if !metadata.is_regular() {
        return Err(format!("not a remote file: {remote_path}"));
    }

    let local_path = build_open_file_cache_path(terminal_id, &resolved_path)?;
    let mut remote_file = sftp
        .open(&resolved_path)
        .await
        .map_err(|error| format!("failed to read remote file {remote_path}: {error}"))?;
    let mut local_file = tokio::fs::File::create(&local_path)
        .await
        .map_err(|error| format!("failed to create temporary file: {error}"))?;
    tokio::io::copy(&mut remote_file, &mut local_file)
        .await
        .map_err(|error| format!("failed to download remote file {remote_path}: {error}"))?;
    local_file
        .flush()
        .await
        .map_err(|error| format!("failed to finish temporary file: {error}"))?;
    Ok(local_path)
}

fn build_open_file_cache_path(terminal_id: u32, remote_path: &str) -> Result<PathBuf, String> {
    let cache_directory = std::env::temp_dir().join(OPEN_FILE_CACHE_DIRECTORY);
    std::fs::create_dir_all(&cache_directory)
        .map_err(|error| format!("failed to create temporary file directory: {error}"))?;
    prune_open_file_cache(&cache_directory);

    let normalized_remote_path = remote_path.replace('\\', "/");
    let file_name = normalized_remote_path
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty())
        .unwrap_or("remote-file");
    let sanitized_file_name: String = file_name
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '_') {
                character
            } else {
                '_'
            }
        })
        .take(120)
        .collect();
    let mut hasher = DefaultHasher::new();
    terminal_id.hash(&mut hasher);
    remote_path.hash(&mut hasher);
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
        .hash(&mut hasher);
    Ok(cache_directory.join(format!("{:016x}-{sanitized_file_name}", hasher.finish())))
}

fn prune_open_file_cache(cache_directory: &Path) {
    let Ok(entries) = std::fs::read_dir(cache_directory) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let is_expired = metadata
            .modified()
            .ok()
            .and_then(|modified_at| modified_at.elapsed().ok())
            .is_some_and(|age| age > OPEN_FILE_CACHE_MAX_AGE);
        if metadata.is_file() && is_expired {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

fn sort_entries(entries: &mut [FileBrowserEntry]) {
    entries.sort_by(|left, right| {
        right
            .is_directory
            .cmp(&left.is_directory)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
            .then_with(|| left.name.cmp(&right.name))
    });
}

fn system_time_to_millis(time: SystemTime) -> Option<u64> {
    let duration = time.duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(duration.as_millis()).ok()
}

fn remote_parent_path(path: &str) -> Option<String> {
    let trimmed_path = path.trim_end_matches('/');
    if trimmed_path.is_empty() {
        return None;
    }
    let separator_index = trimmed_path.rfind('/')?;
    if separator_index == 0 {
        Some("/".to_string())
    } else {
        Some(trimmed_path[..separator_index].to_string())
    }
}

#[cfg(test)]
mod tests {
    use std::time::{SystemTime, UNIX_EPOCH};

    use russh_sftp::protocol::FileAttributes;

    use super::{
        list_local_directory, remote_parent_path, resolve_local_file_path,
        should_resolve_sftp_entry_metadata,
    };

    #[test]
    fn sorts_directories_before_files() {
        let unique_suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be after epoch")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "xsterm-file-browser-{}-{unique_suffix}",
            std::process::id()
        ));
        std::fs::create_dir_all(directory.join("Folder Z")).expect("create nested folder");
        std::fs::write(directory.join("alpha.txt"), b"alpha").expect("create file");

        let listing = list_local_directory(None, directory.to_string_lossy().as_ref())
            .expect("list temporary directory");

        std::fs::remove_dir_all(&directory).expect("remove temporary directory");
        assert!(listing.entries[0].is_directory);
        assert_eq!(listing.entries[0].name, "Folder Z");
        assert_eq!(listing.entries[1].name, "alpha.txt");
    }

    #[test]
    fn derives_parent_for_remote_paths() {
        assert_eq!(remote_parent_path("/home/user"), Some("/home".to_string()));
        assert_eq!(remote_parent_path("/home"), Some("/".to_string()));
        assert_eq!(remote_parent_path("/"), None);
    }

    #[test]
    fn resolves_symlinks_and_unknown_sftp_entries_but_keeps_known_types() {
        let mut directory = FileAttributes::default();
        directory.set_dir(true);
        let mut file = FileAttributes::default();
        file.set_regular(true);
        let mut symlink = FileAttributes::default();
        symlink.set_symlink(true);

        assert!(!should_resolve_sftp_entry_metadata(&directory));
        assert!(!should_resolve_sftp_entry_metadata(&file));
        assert!(should_resolve_sftp_entry_metadata(&symlink));
        assert!(should_resolve_sftp_entry_metadata(
            &FileAttributes::default()
        ));
    }

    #[test]
    fn resolves_files_for_opening_and_rejects_directories() {
        let unique_suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be after epoch")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "xsterm-file-open-{}-{unique_suffix}",
            std::process::id()
        ));
        std::fs::create_dir_all(&directory).expect("create temporary directory");
        std::fs::write(directory.join("notes.txt"), b"notes").expect("create temporary file");

        let resolved_file =
            resolve_local_file_path("notes.txt", directory.to_string_lossy().as_ref())
                .expect("resolve temporary file");
        assert!(resolved_file.is_file());
        assert_eq!(resolved_file.file_name().unwrap(), "notes.txt");

        let directory_error = resolve_local_file_path(".", directory.to_string_lossy().as_ref())
            .expect_err("reject directory");
        assert!(directory_error.contains("not a file"));

        std::fs::remove_dir_all(&directory).expect("remove temporary directory");
    }
}
