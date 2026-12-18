import packageInfo from "../../package.json";

declare const __APP_COMMIT_HASH__: string;

export const APP_BUILD_INFO = {
  version: packageInfo.version,
  commitHash: typeof __APP_COMMIT_HASH__ === "undefined" ? "unknown" : __APP_COMMIT_HASH__,
} as const;
