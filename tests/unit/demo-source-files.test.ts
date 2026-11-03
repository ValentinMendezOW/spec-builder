import { describe, expect, it } from "vitest";
import {
  currentDemoSourceFilename,
  demoMarkdownSourceRenames,
} from "@/lib/ux/demo-source-files";

describe("English demo Markdown download names", () => {
  it("recognizes historical names without rewriting stored source records", () => {
    const stored = Object.keys(demoMarkdownSourceRenames).map(
      (name, index) => ({ name, sourceId: `source-${index}` }),
    );
    const before = structuredClone(stored);
    for (const filename of Object.values(demoMarkdownSourceRenames)) {
      expect(
        stored.some(
          (source) => currentDemoSourceFilename(source.name) === filename,
        ),
      ).toBe(true);
      expect(currentDemoSourceFilename(filename)).toBe(filename);
    }
    expect(stored).toEqual(before);
  });

  it("does not alias or rename arbitrary uploaded filenames", () => {
    expect(currentDemoSourceFilename("requisitos-del-cliente.md")).toBe(
      "requisitos-del-cliente.md",
    );
    expect(currentDemoSourceFilename("external-quality-guide.md")).toBe(
      "external-quality-guide.md",
    );
    expect(currentDemoSourceFilename("constructor")).toBe("constructor");
  });
});
