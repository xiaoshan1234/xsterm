export type FileOpenCategory = "image" | "text" | "video";

export type FileOpenPrograms = Record<FileOpenCategory, string>;
export type SessionFileOpener = (terminalId: TerminalId, path: string) => Promise<void>;

export const DEFAULT_FILE_OPEN_PROGRAMS: FileOpenPrograms = {
  image: "",
  text: "",
  video: "",
};

const IMAGE_EXTENSIONS = new Set([
  "avif",
  "bmp",
  "gif",
  "ico",
  "jpeg",
  "jpg",
  "png",
  "svg",
  "tif",
  "tiff",
  "webp",
]);

const TEXT_EXTENSIONS = new Set([
  "bash",
  "bat",
  "c",
  "cfg",
  "cmd",
  "conf",
  "cpp",
  "cs",
  "css",
  "csv",
  "env",
  "go",
  "gql",
  "graphql",
  "h",
  "hpp",
  "htm",
  "html",
  "ini",
  "java",
  "js",
  "json",
  "jsonc",
  "jsx",
  "lock",
  "log",
  "markdown",
  "md",
  "mjs",
  "py",
  "rs",
  "scss",
  "sh",
  "sql",
  "svelte",
  "toml",
  "ts",
  "tsx",
  "txt",
  "vue",
  "xml",
  "yaml",
  "yml",
  "zsh",
]);

const VIDEO_EXTENSIONS = new Set([
  "3gp",
  "avi",
  "flv",
  "m4v",
  "mkv",
  "mov",
  "mp4",
  "mpeg",
  "mpg",
  "ogv",
  "webm",
  "wmv",
]);

export function classifyFileForOpening(filePath: string): FileOpenCategory | null {
  const normalizedPath = filePath.trim().split("\\").join("/");
  const fileName = normalizedPath.slice(normalizedPath.lastIndexOf("/") + 1);
  const extensionIndex = fileName.lastIndexOf(".");
  if (extensionIndex < 0 || extensionIndex === fileName.length - 1) return null;
  const extension = fileName.slice(extensionIndex + 1).toLowerCase();

  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (TEXT_EXTENSIONS.has(extension)) return "text";
  if (VIDEO_EXTENSIONS.has(extension)) return "video";
  return null;
}

export function resolveFileOpenProgram(
  filePath: string,
  programs: FileOpenPrograms,
): string | undefined {
  const category = classifyFileForOpening(filePath);
  if (category === null) return undefined;
  const program = programs[category].trim();
  return program || undefined;
}
import type { TerminalId } from "../../models";
