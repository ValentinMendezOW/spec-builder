import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { prepareAnalysisExampleDocument } from "@/fixtures/prepared-analysis-journeys";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import {
  analysisDocumentText,
  composeAnalysisDocument,
} from "@/lib/exports/analysis-document";
import {
  createPreparedBrdExample,
  isPreparedBrdExample,
} from "@/lib/workflow/prepared-brd-example";

describe("prepared editable BRD examples", () => {
  it.each(["missing", "ambiguous"] as const)(
    "leaves the combined operations proposal unsupported when one required passage is %s",
    (mode) => {
      const original = createDemoProject();
      const sources = structuredClone(original.sources);
      const operations = sources.find((source) =>
        source.filename.includes("pilot-operations"),
      )!;
      expect(operations).toBeDefined();
      if (mode === "missing") operations.included = false;
      else {
        const duplicate = structuredClone(operations);
        duplicate.documentId += "-copy";
        duplicate.chunks.forEach((chunk) => {
          chunk.documentId = duplicate.documentId;
          chunk.chunkId += "-copy";
        });
        sources.push(duplicate);
      }
      const prepared = prepareAnalysisExampleDocument(original.prd!, sources);
      expect(
        prepared.requirements.find(
          (requirement) => requirement.requirementId === "REQ-FUN-004",
        ),
      ).toMatchObject({
        status: "Proposed",
        sourceReferences: [],
        inference: true,
        confidenceLabel: "Low",
        humanApprovalStatus: "Not approved",
      });
      expect(
        original.prd!.requirements.find(
          (requirement) => requirement.requirementId === "REQ-FUN-004",
        )!.status,
      ).toBe("Unresolved");
    },
  );
  it.each(["missing", "ambiguous"] as const)(
    "does not invent evidence when a new example version has %s source matches",
    (mode) => {
      let project = startNewVersion(createPreparedBrdExample("en"), {
        reason: "Check current source evidence",
      });
      const source = project.sources.find((candidate) =>
        candidate.filename.includes("architecture-controls"),
      )!;
      if (mode === "missing") source.included = false;
      else {
        const duplicate = structuredClone(source);
        duplicate.documentId += "-copy";
        duplicate.chunks.forEach((chunk) => {
          chunk.documentId = duplicate.documentId;
          chunk.chunkId += "-copy";
        });
        project.sources.push(duplicate);
      }
      project = runDemoAction(project, "analyze-readiness");
      for (const question of project.clarificationQuestions) {
        if (question.status === "Open")
          project = runDemoAction(project, "answer-clarification", {
            questionId: question.questionId,
            disposition: "Answered",
            response:
              "Demo example: the owner reviewed the question; source support remains subject to verification.",
          });
      }
      project = runDemoAction(project, "generate-prd");
      const requirement = project.prd!.requirements.find(
        (item) => item.requirementId === "REQ-SEC-001",
      )!;
      expect(requirement.sourceReferences).toEqual([]);
      expect(requirement.inference).toBe(true);
      expect(
        project.prd!.userJourneys.find(
          (journey) => journey.journeyId === "journey-controlled-access",
        )!.sourceReferences,
      ).toEqual([]);
      expect(project.approvals).toEqual([]);
    },
  );

  it.each(["en", "es"] as const)(
    "keeps a newly generated %s example version aligned without changing its archived draft",
    (language) => {
      const original = createPreparedBrdExample(language);
      const originalDocument = structuredClone(original.prd);
      let project = startNewVersion(original, {
        reason: "Rehearse a new example version",
      });
      project = runDemoAction(project, "analyze-readiness");
      for (const question of project.clarificationQuestions) {
        if (question.status === "Open")
          project = runDemoAction(project, "answer-clarification", {
            questionId: question.questionId,
            disposition: "Answered",
            response:
              "Demo example: the owner explicitly reviewed the documented pilot decision.",
          });
      }
      project = runDemoAction(project, "generate-prd");
      expect(project.prd!.userJourneys).toHaveLength(3);
      expect(
        analysisDocumentText(composeAnalysisDocument(project)),
      ).not.toMatch(
        /consent|consentimiento|five and seven|five or seven|cinco y siete|cinco o siete/i,
      );
      expect(
        project.prd!.requirements.map(
          (requirement) => requirement.requirementId,
        ),
      ).toEqual(
        originalDocument!.requirements.map(
          (requirement) => requirement.requirementId,
        ),
      );
      expect(project.prdVersions[0]!.snapshot).toEqual(originalDocument);
      expect(original.prd).toEqual(originalDocument);
      expect(project.prd!.approval).toBeNull();
      expect(project.approvals).toEqual([]);
      for (const reference of project.prd!.userJourneys.flatMap(
        (journey) => journey.sourceReferences,
      )) {
        const source = project.sources.find(
          (item) => item.documentId === reference.documentId,
        )!;
        expect(
          source.chunks.find((chunk) => chunk.chunkId === reference.chunkId)!
            .text,
        ).toContain(reference.shortEvidenceSnippet);
      }
      expect(
        project.prd!.userJourneys.every(
          (journey) => journey.sourceReferences.length > 0,
        ),
      ).toBe(true);
    },
  );

  it.each(["en", "es"] as const)(
    "provides three evidence-backed dossier use cases in %s without copying the legacy consent journey",
    (language) => {
      const project = createPreparedBrdExample(language);
      const journeys = project.prd!.userJourneys;
      expect(journeys.map((journey) => journey.journeyId)).toEqual([
        "journey-capture",
        "journey-document-reuse",
        "journey-controlled-access",
      ]);
      expect(journeys[0]!.steps.join(" ")).toContain("dossier_id");
      expect(journeys.map((journey) => journey.name).join(" ")).not.toMatch(
        /consent|consentimiento/i,
      );
      const requirements = ["REQ-FUN-001", "REQ-FUN-002", "REQ-SEC-001"];
      journeys.forEach((journey, index) => {
        const requirement = project.prd!.requirements.find(
          (item) => item.requirementId === requirements[index],
        )!;
        expect(journey.sourceReferences).toEqual(requirement.sourceReferences);
        expect(journey.outcome).toBe(requirement.acceptanceCriteria[0]!.then);
        for (const reference of journey.sourceReferences) {
          const source = project.sources.find(
            (item) => item.documentId === reference.documentId,
          )!;
          expect(
            source.chunks.find((chunk) => chunk.chunkId === reference.chunkId)!
              .text,
          ).toContain(reference.shortEvidenceSnippet);
        }
      });
      expect(project.prd!.approval).toBeNull();
      expect(project.approvals).toEqual([]);
      const text = analysisDocumentText(composeAnalysisDocument(project));
      expect(text).not.toMatch(
        /consent|consentimiento|five and seven|five or seven|cinco y siete|cinco o siete/i,
      );
      expect(text).toContain("30");
      expect(project.prd!.decisions[0]!.status).toBe("Proposed");
      expect(project.prd!.decisions[0]!.decidedBy).toBeNull();
      expect(
        project.prd!.openQuestions.every(
          (question) => question.status === "Open" && question.answer === null,
        ),
      ).toBe(true);
      expect(project.prd!.risks.map((risk) => risk.riskId)).toEqual(
        createDemoProject().prd!.risks.map((risk) => risk.riskId),
      );
      expect(project.prd!.decisions[0]!.sourceReferences).toEqual(
        project.prd!.requirements.find(
          (requirement) => requirement.requirementId === "REQ-DAT-001",
        )!.sourceReferences,
      );
    },
  );

  it("creates complete unapproved workspaces without changing the original fixture", () => {
    const original = createDemoProject();
    const first = createPreparedBrdExample("en");
    const second = createPreparedBrdExample("es");
    expect(first.metadata.projectId).not.toBe(second.metadata.projectId);
    expect(first.prd!.sections).toHaveLength(22);
    expect(first.prd!.requirements).toHaveLength(9);
    expect(first.prd!.status).toBe("Draft");
    expect(first.approvals).toEqual([]);
    expect(first.modelUsage).toEqual([]);
    expect(first.workflowRuns[0]!.state).toBe("HUMAN_REVIEW");
    expect(first.qualityReport!.sectionScores).toHaveLength(22);
    expect(second.prd!.language).toBe("Spanish");
    expect(
      second.prd!.sections.some(
        (section) => section.title === "Resumen ejecutivo",
      ),
    ).toBe(true);
    expect(second.prd!.requirements[0]!.requirementStatement).toContain("debe");
    expect(
      first.prd!.requirements.map((requirement) => requirement.requirementId),
    ).toEqual(
      original.prd!.requirements.map(
        (requirement) => requirement.requirementId,
      ),
    );
    expect(
      first.sources.map((source) => [
        source.preview,
        source.checksum,
        source.chunks.map((chunk) => chunk.text),
      ]),
    ).toEqual(
      original.sources.map((source) => [
        source.preview,
        source.checksum,
        source.chunks.map((chunk) => chunk.text),
      ]),
    );
    for (const source of first.sources) {
      expect(
        second.sources.some((other) => other.documentId === source.documentId),
      ).toBe(false);
      expect(source.projectId).toBe(first.metadata.projectId);
      for (const chunk of source.chunks)
        expect(chunk.documentId).toBe(source.documentId);
    }
    for (const reference of second.prd!.requirements.flatMap(
      (requirement) => requirement.sourceReferences,
    )) {
      const source = second.sources.find(
        (entry) => entry.documentId === reference.documentId,
      )!;
      const chunk = source.chunks.find(
        (entry) => entry.chunkId === reference.chunkId,
      )!;
      expect(chunk.text).toContain(reference.shortEvidenceSnippet);
    }
    expect(createDemoProject()).toEqual(original);
  });

  it("only recognizes the trusted server-created marker", () => {
    const example = createPreparedBrdExample("en");
    expect(isPreparedBrdExample(example)).toBe(true);
    example.auditEvents = [];
    expect(isPreparedBrdExample(example)).toBe(false);
    expect(isPreparedBrdExample(createDemoProject())).toBe(false);
  });
});
