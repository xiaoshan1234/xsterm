import { describe, expect, it } from "vitest";
import { classifyFileForOpening, resolveFileOpenProgram, type FileOpenPrograms } from "./contracts";

const programs: FileOpenPrograms = {
  image: "C:\\Program Files\\Image Viewer\\viewer.exe",
  text: "C:/Tools/editor.exe",
  video: "",
};

describe("file opening classification", () => {
  it("classifies image, text, and video files by extension", () => {
    expect(classifyFileForOpening("assets/photo.JPG")).toBe("image");
    expect(classifyFileForOpening("src\\main.tsx")).toBe("text");
    expect(classifyFileForOpening("media/demo.webm")).toBe("video");
    expect(classifyFileForOpening("archive.zip")).toBeNull();
  });

  it("selects only the configured program for the matching category", () => {
    expect(resolveFileOpenProgram("photo.png", programs)).toBe(
      "C:\\Program Files\\Image Viewer\\viewer.exe",
    );
    expect(resolveFileOpenProgram("notes.md", programs)).toBe("C:/Tools/editor.exe");
    expect(resolveFileOpenProgram("demo.mp4", programs)).toBeUndefined();
    expect(resolveFileOpenProgram("archive.zip", programs)).toBeUndefined();
  });
});
