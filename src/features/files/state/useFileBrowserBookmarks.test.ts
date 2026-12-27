import { describe, expect, it } from "vitest";
import { normalizeFolderBookmarks } from "./useFileBrowserBookmarks";

describe("normalizeFolderBookmarks", () => {
  it("keeps unique non-empty paths for each terminal scope", () => {
    expect(
      normalizeFolderBookmarks({
        "ssh-mac": [" /Users/me ", "/Users/me", "", 42, "/tmp"],
        local: [],
        invalid: "path",
      }),
    ).toEqual({
      "ssh-mac": ["/Users/me", "/tmp"],
    });
  });

  it("ignores malformed persisted bookmark data", () => {
    expect(normalizeFolderBookmarks(["invalid"])).toEqual({});
    expect(normalizeFolderBookmarks(null)).toEqual({});
  });
});
