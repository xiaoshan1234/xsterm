use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use tokio::process::Command;

use crate::shared::git::{GitFileStatus, GitTreeFile, GitTreeSnapshot};

const MAX_GIT_TREE_FILES: usize = 5_000;

pub(crate) async fn load_local_git_tree(cwd: &str) -> Result<GitTreeSnapshot, String> {
    let root_output = run_git(Path::new(cwd), &["rev-parse", "--show-toplevel"])
        .await
        .map_err(|error| format!("Unable to read a Git repository from {cwd}: {error}"))?;
    let root_path_text = String::from_utf8_lossy(&root_output).trim().to_string();
    if root_path_text.is_empty() {
        return Err(format!("Git returned no repository root for {cwd}"));
    }
    let root_path_value =
        std::fs::canonicalize(&root_path_text).unwrap_or_else(|_| root_path_text.into());
    let repository_name = root_path_value
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| root_path_value.to_string_lossy().into_owned());

    let branch = read_git_branch(&root_path_value).await;
    let file_output = run_git(
        &root_path_value,
        &[
            "ls-files",
            "-z",
            "--cached",
            "--others",
            "--exclude-standard",
        ],
    )
    .await
    .map_err(|error| format!("Unable to list repository files: {error}"))?;
    let status_output = run_git(
        &root_path_value,
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    )
    .await
    .map_err(|error| format!("Unable to read Git status: {error}"))?;
    let status_by_path = parse_git_statuses(&status_output);
    let file_entries = build_file_entries(&file_output, status_by_path);
    let is_truncated = file_entries.len() > MAX_GIT_TREE_FILES;
    let files = file_entries.into_iter().take(MAX_GIT_TREE_FILES).collect();

    Ok(GitTreeSnapshot {
        repository_name,
        root_path: root_path_value.to_string_lossy().into_owned(),
        branch,
        files,
        is_truncated,
    })
}

async fn read_git_branch(root_path: &Path) -> Option<String> {
    if let Ok(output) = run_git(root_path, &["symbolic-ref", "--quiet", "--short", "HEAD"]).await {
        let branch = String::from_utf8_lossy(&output).trim().to_string();
        if !branch.is_empty() {
            return Some(branch);
        }
    }

    let commit_output = run_git(root_path, &["rev-parse", "--short", "HEAD"])
        .await
        .ok()?;
    let commit = String::from_utf8_lossy(&commit_output).trim().to_string();
    (!commit.is_empty()).then_some(commit)
}

fn build_file_entries(
    file_output: &[u8],
    mut status_by_path: HashMap<String, GitFileStatus>,
) -> Vec<GitTreeFile> {
    let mut entries_by_path = BTreeMap::new();
    for raw_path in file_output
        .split(|byte| *byte == 0)
        .filter(|path| !path.is_empty())
    {
        let path = String::from_utf8_lossy(raw_path).into_owned();
        entries_by_path.insert(path.clone(), status_by_path.remove(&path));
    }
    for (path, status) in status_by_path {
        entries_by_path.insert(path, Some(status));
    }

    entries_by_path
        .into_iter()
        .map(|(path, status)| GitTreeFile { path, status })
        .collect()
}

fn parse_git_statuses(output: &[u8]) -> HashMap<String, GitFileStatus> {
    let mut status_by_path = HashMap::new();
    let mut records = output
        .split(|byte| *byte == 0)
        .filter(|record| !record.is_empty());

    while let Some(record) = records.next() {
        if record.len() < 3 || record[2] != b' ' {
            continue;
        }
        let code = &record[..2];
        let path = String::from_utf8_lossy(&record[3..]).into_owned();
        if let Some(status) = classify_status(code) {
            status_by_path.insert(path, status);
        }

        // Porcelain v1 with -z appends the original path after rename/copy entries.
        if matches!(code[0], b'R' | b'C') {
            let _ = records.next();
        }
    }

    status_by_path
}

fn classify_status(code: &[u8]) -> Option<GitFileStatus> {
    if code.len() != 2 {
        return None;
    }
    if code == b"??" {
        return Some(GitFileStatus::Untracked);
    }
    if code.contains(&b'U') || matches!(code, b"AA" | b"DD") {
        return Some(GitFileStatus::Conflicted);
    }
    if code[0] == b'R' || code[1] == b'R' {
        return Some(GitFileStatus::Renamed);
    }
    if code.contains(&b'A') {
        return Some(GitFileStatus::Added);
    }
    if code.contains(&b'D') {
        return Some(GitFileStatus::Deleted);
    }
    if code.contains(&b'M') || code.contains(&b'T') {
        return Some(GitFileStatus::Modified);
    }
    None
}

async fn run_git(cwd: &Path, arguments: &[&str]) -> Result<Vec<u8>, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(cwd)
        .args(arguments)
        .output()
        .await
        .map_err(|error| format!("failed to run git: {error}"))?;
    if output.status.success() {
        return Ok(output.stdout);
    }

    let error_message = String::from_utf8_lossy(&output.stderr).trim().to_string();
    Err(if error_message.is_empty() {
        format!("git exited with {}", output.status)
    } else {
        error_message
    })
}

#[cfg(test)]
mod tests {
    use super::{classify_status, parse_git_statuses};
    use crate::shared::git::GitFileStatus;

    #[test]
    fn parses_porcelain_status_records_and_skips_rename_source() {
        let statuses = parse_git_statuses(
            b"?? notes.txt\0 M src/main.rs\0R  src/new.rs\0src/old.rs\0A  added.rs\0",
        );

        assert_eq!(statuses.get("notes.txt"), Some(&GitFileStatus::Untracked));
        assert_eq!(statuses.get("src/main.rs"), Some(&GitFileStatus::Modified));
        assert_eq!(statuses.get("src/new.rs"), Some(&GitFileStatus::Renamed));
        assert_eq!(statuses.get("added.rs"), Some(&GitFileStatus::Added));
        assert!(!statuses.contains_key("src/old.rs"));
    }

    #[test]
    fn classifies_conflicted_statuses_before_other_changes() {
        assert_eq!(classify_status(b"UU"), Some(GitFileStatus::Conflicted));
        assert_eq!(classify_status(b"AA"), Some(GitFileStatus::Conflicted));
        assert_eq!(classify_status(b" M"), Some(GitFileStatus::Modified));
    }
}
