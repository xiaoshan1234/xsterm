import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TerminalId } from "../../../models";
import { ChevronIcon, FileIcon, FolderIcon, GitBranchIcon } from "../../../shared/icons/Icon";
import { gitTreeActions } from "../application/gitTreeActions";
import type { GitFileStatus, GitTreeFile, GitTreeLoader, GitTreeSnapshot } from "../contracts";
import "./GitTreePanel.css";

interface GitTreePanelProps {
  terminalId?: TerminalId;
  loadTree?: GitTreeLoader;
  onOpenFile?: (absolutePath: string) => Promise<void>;
}

type GitTreeNode =
  | {
      kind: "directory";
      name: string;
      path: string;
      children: GitTreeNode[];
    }
  | {
      kind: "file";
      name: string;
      path: string;
      status?: GitFileStatus;
    };

const STATUS_LABELS: Readonly<Record<GitFileStatus, string>> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
  untracked: "U",
  conflicted: "!",
};

const STATUS_TITLES: Readonly<Record<GitFileStatus, string>> = {
  added: "Added",
  modified: "Modified",
  deleted: "Deleted",
  renamed: "Renamed",
  untracked: "Untracked",
  conflicted: "Conflicted",
};

export function GitTreePanel({
  terminalId,
  loadTree = gitTreeActions.getSessionGitTree,
  onOpenFile,
}: GitTreePanelProps) {
  const [snapshot, setSnapshot] = useState<GitTreeSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [openingFilePath, setOpeningFilePath] = useState<string | null>(null);
  const [expandedDirectoryPaths, setExpandedDirectoryPaths] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const requestSequenceRef = useRef(0);
  const rootPathRef = useRef<string | null>(null);

  const openTree = useCallback(async () => {
    if (terminalId === undefined) return;
    const requestSequence = ++requestSequenceRef.current;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const nextSnapshot = await loadTree(terminalId);
      if (requestSequence !== requestSequenceRef.current) return;
      if (rootPathRef.current !== nextSnapshot.rootPath) {
        rootPathRef.current = nextSnapshot.rootPath;
        setExpandedDirectoryPaths(new Set());
      }
      setSnapshot(nextSnapshot);
    } catch (cause) {
      if (requestSequence !== requestSequenceRef.current) return;
      setErrorMessage(toErrorMessage(cause));
    } finally {
      if (requestSequence === requestSequenceRef.current) {
        setIsLoading(false);
      }
    }
  }, [loadTree, terminalId]);

  useEffect(() => {
    requestSequenceRef.current += 1;
    rootPathRef.current = null;
    setSnapshot(null);
    setExpandedDirectoryPaths(new Set());
    setErrorMessage(null);
    setIsLoading(false);
    void openTree();
  }, [openTree]);

  const treeNodes = useMemo(() => buildGitTree(snapshot?.files ?? []), [snapshot?.files]);

  const toggleDirectory = (path: string) => {
    setExpandedDirectoryPaths((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleOpenFile = async (relativePath: string) => {
    if (!snapshot || !onOpenFile || openingFilePath !== null) return;
    setOpeningFilePath(relativePath);
    setErrorMessage(null);
    try {
      await onOpenFile(resolveGitFilePath(snapshot.rootPath, relativePath));
    } catch (cause) {
      setErrorMessage(toErrorMessage(cause));
    } finally {
      setOpeningFilePath(null);
    }
  };

  if (terminalId === undefined) {
    return <p className="git-tree-empty">No active terminal.</p>;
  }

  return (
    <div className="git-tree">
      <header className="git-tree-summary">
        <div className="git-tree-repository">
          <GitBranchIcon size={15} className="git-tree-repository-icon" />
          <div className="git-tree-repository-copy">
            <strong title={snapshot?.rootPath}>
              {snapshot?.repositoryName ?? "Git repository"}
            </strong>
            <span title={snapshot?.rootPath}>
              {snapshot ? (snapshot.branch ?? "No branch yet") : "Reading repository"}
            </span>
          </div>
          <button
            type="button"
            className="git-tree-refresh"
            aria-label="Refresh Git tree"
            title="Refresh Git tree"
            disabled={isLoading}
            onClick={() => void openTree()}
          >
            ↻
          </button>
        </div>
      </header>

      {errorMessage && (
        <div className="git-tree-error" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="git-tree-scroll" aria-busy={isLoading}>
        {isLoading && !snapshot && <p className="git-tree-empty">Loading repository…</p>}
        {!isLoading && !errorMessage && snapshot?.files.length === 0 && (
          <p className="git-tree-empty">This repository has no tracked or untracked files.</p>
        )}
        {treeNodes.length > 0 && (
          <div className="git-tree-nodes" role="tree" aria-label="Repository files">
            {treeNodes.map((node) => (
              <GitTreeNodeView
                key={node.path}
                node={node}
                depth={0}
                expandedDirectoryPaths={expandedDirectoryPaths}
                openingFilePath={openingFilePath}
                onToggleDirectory={toggleDirectory}
                onOpenFile={onOpenFile ? (path) => void handleOpenFile(path) : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {snapshot?.isTruncated && (
        <p className="git-tree-notice">Only the first 5,000 repository files are shown.</p>
      )}
    </div>
  );
}

interface GitTreeNodeViewProps {
  node: GitTreeNode;
  depth: number;
  expandedDirectoryPaths: ReadonlySet<string>;
  openingFilePath: string | null;
  onToggleDirectory: (path: string) => void;
  onOpenFile?: (path: string) => void;
}

function GitTreeNodeView({
  node,
  depth,
  expandedDirectoryPaths,
  openingFilePath,
  onToggleDirectory,
  onOpenFile,
}: GitTreeNodeViewProps) {
  const rowStyle = { paddingInlineStart: `${8 + depth * 14}px` };

  if (node.kind === "file") {
    return (
      <div
        className={`git-tree-row git-tree-row--file${onOpenFile ? " git-tree-row--openable" : ""}`}
        role="treeitem"
        aria-level={depth + 1}
        aria-busy={openingFilePath === node.path}
        tabIndex={0}
        title={onOpenFile ? `${node.path} — Double-click to open` : node.path}
        style={rowStyle}
        onDoubleClick={() => onOpenFile?.(node.path)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onOpenFile) {
            event.preventDefault();
            onOpenFile(node.path);
          }
        }}
      >
        <FileIcon size={14} className="git-tree-file-icon" />
        <span className="git-tree-node-name">{node.name}</span>
        {node.status && (
          <span
            className={`git-tree-status git-tree-status--${node.status}`}
            title={STATUS_TITLES[node.status]}
          >
            {STATUS_LABELS[node.status]}
          </span>
        )}
      </div>
    );
  }

  const isExpanded = expandedDirectoryPaths.has(node.path);
  return (
    <div role="treeitem" aria-level={depth + 1} aria-expanded={isExpanded}>
      <button
        type="button"
        className="git-tree-row git-tree-row--directory"
        title={node.path}
        style={rowStyle}
        onClick={() => onToggleDirectory(node.path)}
      >
        <span className={`git-tree-chevron${isExpanded ? " git-tree-chevron--open" : ""}`}>
          <ChevronIcon size={11} />
        </span>
        <FolderIcon size={14} className="git-tree-folder-icon" />
        <span className="git-tree-node-name">{node.name}</span>
        <span className="git-tree-directory-children-count">{node.children.length}</span>
      </button>
      {isExpanded && (
        <div role="group">
          {node.children.map((child) => (
            <GitTreeNodeView
              key={child.path}
              node={child}
              depth={depth + 1}
              expandedDirectoryPaths={expandedDirectoryPaths}
              openingFilePath={openingFilePath}
              onToggleDirectory={onToggleDirectory}
              onOpenFile={onOpenFile}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function resolveGitFilePath(rootPath: string, relativePath: string): string {
  const pathSeparator = rootPath.includes("\\") ? "\\" : "/";
  const normalizedRoot = rootPath.replace(/[\\/]+$/, "");
  const normalizedRelativePath = relativePath.replace(/[\\/]+/g, pathSeparator);
  return `${normalizedRoot}${pathSeparator}${normalizedRelativePath}`;
}

function buildGitTree(files: readonly GitTreeFile[]): GitTreeNode[] {
  const rootNodes: GitTreeNode[] = [];
  const directoryByPath = new Map<string, Extract<GitTreeNode, { kind: "directory" }>>();

  for (const file of files) {
    const pathSegments = file.path.split("/").filter(Boolean);
    if (pathSegments.length === 0) continue;

    let siblings = rootNodes;
    const currentPathSegments: string[] = [];
    for (const segment of pathSegments.slice(0, -1)) {
      currentPathSegments.push(segment);
      const currentPath = currentPathSegments.join("/");
      let directory = directoryByPath.get(currentPath);
      if (!directory) {
        directory = {
          kind: "directory",
          name: segment,
          path: currentPath,
          children: [],
        };
        directoryByPath.set(currentPath, directory);
        siblings.push(directory);
      }
      siblings = directory.children;
    }

    siblings.push({
      kind: "file",
      name: pathSegments[pathSegments.length - 1],
      path: file.path,
      ...(file.status === undefined ? {} : { status: file.status }),
    });
  }

  sortGitTree(rootNodes);
  return rootNodes;
}

function sortGitTree(nodes: GitTreeNode[]): void {
  nodes.sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === "directory" ? -1 : 1;
    return (
      left.name.localeCompare(right.name, undefined, { sensitivity: "base" }) ||
      left.name.localeCompare(right.name)
    );
  });
  for (const node of nodes) {
    if (node.kind === "directory") sortGitTree(node.children);
  }
}

function toErrorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return typeof cause === "string" ? cause : "Unable to read the Git repository.";
}
