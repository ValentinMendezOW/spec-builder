import { describe, expect, it } from "vitest";
import { displayMetadata } from "@/lib/ux/display-metadata";

describe("display metadata", () => {
  it("formats legacy citation and project separators without mutating the input record", () => {
    const record = Object.freeze({
      name: "Saved initiative · Original wording",
      citation: "SRC-001 · chunk 3",
    });
    expect(displayMetadata(record.name)).toBe(
      "Saved initiative / Original wording",
    );
    expect(displayMetadata(record.citation)).toBe("SRC-001 / chunk 3");
    expect(record).toEqual({
      name: "Saved initiative · Original wording",
      citation: "SRC-001 · chunk 3",
    });
  });
  it("retains IDs and already current separators", () => {
    expect(displayMetadata("SRC-001 / chunk-3")).toBe("SRC-001 / chunk-3");
  });
});
