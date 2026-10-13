import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runSyntheticWorkflowSmoke } from "@/scripts/smoke-live-workflow";
import { CanonicalProjectSchema } from "@/lib/schemas";

describe("isolated deployment smoke harness", () => {
  it("runs all five real workflow boundaries offline with private archives, bounded calls and no approval", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "spec-smoke-"));
    try {
      const summary = await runSyntheticWorkflowSmoke({
        offline: true,
        archiveRoot: root,
      });
      expect(summary).toMatchObject({
        status: "completed",
        mode: "offline",
        calls: 5,
        maximumCalls: 5,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      });
      expect(summary.metrics.map((metric) => metric.workflowStep)).toEqual([
        "readiness",
        "readiness",
        "readiness",
        "authoring",
        "review",
      ]);
      const directory = path.join(root, summary.runId);
      const files = await readdir(directory);
      expect(files.filter((file) => /-request.json$/.test(file))).toHaveLength(
        5,
      );
      const request = JSON.parse(
        await readFile(path.join(directory, "1-request.json"), "utf8"),
      );
      expect(request.hashes.prompt).toMatch(/^[a-f0-9]{64}$/);
      expect(request.hashes.outputSchema).toMatch(/^[a-f0-9]{64}$/);
      expect(
        (await stat(path.join(directory, "1-request.json"))).mode & 0o077,
      ).toBe(0);
      const project = CanonicalProjectSchema.parse(
        JSON.parse(
          await readFile(path.join(directory, "canonical-output.json"), "utf8"),
        ),
      );
      expect(project.metadata.projectId).toMatch(/^synthetic-smoke-/);
      expect(project.prd?.approval).toBeNull();
      expect(project.approvals).toEqual([]);
      expect(project.prd?.requirements).toHaveLength(10);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
