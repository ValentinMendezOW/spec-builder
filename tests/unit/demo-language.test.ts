import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import brdTemplate from "@/config/templates/brd-standard-v1.json";
import {
  PRDDocumentSchema,
  type CanonicalProject,
  type PRDDocument,
} from "@/lib/schemas";
import { validateCanonicalProject } from "@/lib/validation";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { startNewVersion } from "@/lib/workflow/start-new-version";

function generate(project: CanonicalProject): CanonicalProject {
  let current = runDemoAction(project, "analyze-readiness");
  for (const question of current.clarificationQuestions) {
    if (question.status === "Open")
      current = runDemoAction(current, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response:
          "El responsable humano confirma la decisión documentada para el piloto.",
      });
  }
  return runDemoAction(current, "generate-prd");
}

function evidence(prd: PRDDocument) {
  return {
    references: [
      ...prd.sections,
      ...prd.objectives,
      ...prd.userJourneys,
      ...prd.requirements,
      ...prd.dependencies,
      ...prd.decisions,
    ].map((artifact) => artifact.sourceReferences),
    appendix: prd.sourceAppendix,
  };
}

describe("authored deterministic BRD language", () => {
  it("provides actual Spanish prose across the document without translating evidence or changing canonical IDs", () => {
    const original = createDemoProject().prd!;
    const originalCopy = structuredClone(original);
    const spanish = createSpanishDemoBrd();
    expect(PRDDocumentSchema.safeParse(spanish).success).toBe(true);
    expect(spanish.language).toBe("Spanish");
    expect(spanish.sections).toHaveLength(brdTemplate.sections.length);
    expect(spanish.sections.map((section) => section.sectionId)).toEqual(
      original.sections.map((section) => section.sectionId),
    );
    for (const [index, section] of spanish.sections.entries()) {
      expect(section.title).not.toBe(original.sections[index]!.title);
      expect(section.content).not.toBe(original.sections[index]!.content);
      expect(section.content.length).toBeGreaterThan(40);
      expect(section.requirementIds).toEqual(
        original.sections[index]!.requirementIds,
      );
      expect(section.order).toBe(original.sections[index]!.order);
    }
    for (const [index, requirement] of spanish.requirements.entries()) {
      const english = original.requirements[index]!;
      expect(requirement.requirementId).toBe(english.requirementId);
      expect(requirement.title).not.toBe(english.title);
      expect(requirement.requirementStatement).toMatch(/\bdebe\b/);
      expect(requirement.requirementStatement).not.toBe(
        english.requirementStatement,
      );
      expect(requirement.rationale).not.toBe(english.rationale);
      expect(requirement.acceptanceCriteria[0]!.criterionId).toBe(
        english.acceptanceCriteria[0]!.criterionId,
      );
      expect(requirement.acceptanceCriteria[0]!.statement).not.toBe(
        english.acceptanceCriteria[0]!.statement,
      );
      expect(requirement.status).toBe(english.status);
      expect(requirement.inference).toBe(english.inference);
      expect(requirement.humanApprovalStatus).toBe("Not approved");
    }
    expect(
      spanish.sections.find(
        (section) => section.sectionId === "objectives-and-success-measures",
      )!.content,
    ).toMatch(/42.*15.*70.*tres minutos/);
    expect(spanish.objectives[0]!.statement).toMatch(/^Reducir/);
    expect(spanish.stakeholders[0]!.responsibilities[0]).toBe(
      "Confirmar el alcance de canales",
    );
    expect(spanish.userJourneys[0]!.steps).toContain("Enviar la elección");
    expect(spanish.dependencies[0]!.title).toBe(
      "Servicio corporativo de identidad",
    );
    expect(
      spanish.risks.every(
        (risk) =>
          risk.mitigation !==
          original.risks.find((entry) => entry.riskId === risk.riskId)!
            .mitigation,
      ),
    ).toBe(true);
    expect(
      spanish.openQuestions.every((question) =>
        question.question.startsWith("¿"),
      ),
    ).toBe(true);
    expect(spanish.decisions[0]!.decision).toMatch(/^Utilizar/);
    expect(evidence(spanish)).toEqual(evidence(original));
    expect(JSON.stringify(evidence(spanish))).toContain(
      "The solution must create one dossier_id",
    );
    expect(createDemoProject().prd).toEqual(originalCopy);
  });

  it("generates and versions Spanish canonical content while keeping template checks and the original project intact", () => {
    const original = createDemoStarterProject();
    original.metadata.outputLanguage = "Spanish";
    const before = structuredClone(original);
    const project = generate(original);
    expect(project.prd!.language).toBe("Spanish");
    expect(project.prd!.sections[0]!.title).toBe(
      "Control del documento e historial de versiones",
    );
    expect(project.prd!.requirements[0]!.requirementStatement).toMatch(
      /^La solución debe crear/,
    );
    expect(project.prdVersions).toHaveLength(1);
    expect(project.prdVersions[0]!.snapshot).toEqual(project.prd);
    expect(project.prdVersions[0]!.snapshot.sections[1]!.title).toBe(
      "Resumen ejecutivo",
    );
    expect(
      validateCanonicalProject(project).filter(
        (finding) =>
          finding.category === "Required section" ||
          finding.category === "Source reference",
      ),
    ).toEqual([]);
    expect(original).toEqual(before);
    expect(project.sources).toEqual(original.sources);
    expect(project.approvals).toEqual([]);
    expect(project.prd!.approval).toBeNull();
  });

  it("keeps a Spanish draft and its targeted revision Spanish with independent immutable snapshots", () => {
    let project = createDemoStarterProject();
    project.metadata.outputLanguage = "Spanish";
    project = generate(project);
    const initialSnapshot = structuredClone(project.prdVersions[0]!.snapshot);
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "run-review");
    const beforeRevision = structuredClone(project);
    const revised = runDemoAction(project, "revise-prd");
    const criterion = revised.prd!.requirements.find(
      (entry) => entry.requirementId === "REQ-FUN-003",
    )!.acceptanceCriteria[0]!;
    expect(criterion.statement).toMatch(/^Dado un solicitante/);
    expect(criterion.when).toContain("Web PyME");
    expect(criterion.then).toMatch(/^Se devuelven/);
    expect(criterion.reviewStatus).toBe("Reviewed");
    expect(revised.prd!.changeLog.at(-1)!.reason).toMatch(
      /^Hacer que el criterio/,
    );
    expect(revised.prd!.language).toBe("Spanish");
    expect(revised.prdVersions.at(-1)!.snapshot).toEqual(revised.prd);
    expect(revised.prdVersions[0]!.snapshot).toEqual(initialSnapshot);
    expect(project).toEqual(beforeRevision);
    expect(revised.prd!.approval).toBeNull();
  });

  it("creates Spanish content only in a new version and preserves the historical English document and intake", () => {
    const english = generate(createDemoStarterProject());
    const previous = structuredClone(english);
    const next = startNewVersion(english, {
      reason: "Preparar una nueva versión del BRD en español.",
      outputLanguage: "Spanish",
    });
    const spanish = generate(next);
    expect(spanish.prd!.language).toBe("Spanish");
    expect(spanish.prd!.sections[1]!.title).toBe("Resumen ejecutivo");
    expect(spanish.prd!.version).toBe("0.2");
    expect(spanish.prdVersions[0]).toEqual(previous.prdVersions[0]);
    expect(spanish.prdVersions.at(-1)!.previousVersionId).toBe(
      previous.prdVersions[0]!.versionId,
    );
    expect(spanish.intakeArchives[0]!.metadata.outputLanguage).toBe("English");
    expect(english).toEqual(previous);
  });

  it("does not relabel or translate an existing saved draft when metadata language differs", () => {
    const saved = createDemoProject();
    saved.metadata.outputLanguage = "Spanish";
    const content = structuredClone(saved.prd!);
    const versions = structuredClone(saved.prdVersions);
    const project = generate(saved);
    expect(project.prd!.language).toBe("English");
    expect(
      project.prd!.sections.map(({ title, content }) => ({ title, content })),
    ).toEqual(
      content.sections.map(({ title, content }) => ({ title, content })),
    );
    expect(
      project.prd!.requirements.map(
        ({ title, requirementStatement, rationale, acceptanceCriteria }) => ({
          title,
          requirementStatement,
          rationale,
          acceptanceCriteria,
        }),
      ),
    ).toEqual(
      content.requirements.map(
        ({ title, requirementStatement, rationale, acceptanceCriteria }) => ({
          title,
          requirementStatement,
          rationale,
          acceptanceCriteria,
        }),
      ),
    );
    expect(project.prdVersions).toEqual(versions);
    expect(saved.prd).toEqual(content);
  });
});
