import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import {
  enrichReadinessIntake,
  stakeholderQuestion,
} from "@/lib/workflow/intake-discovery";
import {
  addIntakeBlockers,
  intakeBlockerFingerprint,
  refreshIntakeBlockers,
  resolveIntakeBlocker,
} from "@/lib/workflow/intake-blockers";
import {
  demoReadinessInLanguage,
  demoReviewFindingInLanguage,
  deterministicReviewFindingInLanguage,
  operationNarrative,
  operationQuotedDetail,
} from "@/lib/workflow/operation-narrative-language";

describe("new deterministic operation narratives", () => {
  it.each([
    [
      "La sección «Original title» está marcada como Complete pero está vacía.",
      "Section 'Original title' is marked Complete but is empty.",
    ],
    [
      "La sección «Original title» está marcada como Approved pero está vacía.",
      "Section 'Original title' is marked Approved but is empty.",
    ],
    ...[
      "requirement",
      "dependency",
      "risk",
      "open-question",
      "affected-requirement",
      "source-requirement",
    ].map((type) => [
      `REQ-FUN-001 contiene referencias desconocidas de tipo ${type}: Original-ID.`,
      `REQ-FUN-001 contains unknown ${type} references: Original-ID.`,
    ]),
  ])(
    "preserves backwards display compatibility for saved mixed-copy templates: %s",
    (explanation, expected) => {
      const original = {
        ...createDemoProject().reviewFindings[0]!,
        source: "Deterministic" as const,
        explanation,
      };
      expect(
        deterministicReviewFindingInLanguage(original, "English").explanation,
      ).toBe(expected);
    },
  );

  it.each([
    "Configured required BRD section 'Original title «DOC-123» / v2' is missing.",
    "Configured required PRD section 'Original title / v2' is empty.",
    "Section 'Original title / v2' is marked Complete but is empty.",
    "Section 'Original title / v2' is marked Approved but is empty.",
    "Original source label / DOC-123 contains an invalid or fabricated source reference.",
    "Requirement ID REQ-FUN-001 is not unique.",
    "Requirement ID Original-ID does not follow the stable convention.",
    "REQ-FUN-001 has no acceptance criteria.",
    "REQ-FUN-001 uses mandatory language but has no reviewable acceptance criterion.",
    "REQ-FUN-001 has no source reference and is not marked inferred.",
    "REQ-FUN-001 is both unresolved and approved.",
    "REQ-FUN-001 contains an unresolved placeholder.",
    "Requirements REQ-FUN-001, REQ-FUN-002 have identical normalized statements.",
    ...[
      "requirement",
      "dependency",
      "risk",
      "open-question",
      "affected-requirement",
      "source-requirement",
    ].map(
      (type) =>
        `REQ-FUN-001 contains unknown ${type} references: Original-ID, DOC-123.`,
    ),
    "DEMO-001 has an empty Summary.",
    "DEMO-001 references unknown parent Original-parent-ID.",
    "transition-001 records a prohibited APPROVED -> REVISING transition.",
    "The human resolution of “Original human wording / «DOC-123»\nsecond line” requires reconciliation with draft 0.2. Recording the decision did not update the document prose.",
  ])(
    "round-trips the exact deterministic template and literal captures: %s",
    (explanation) => {
      const original = {
        ...createDemoProject().reviewFindings[0]!,
        source: "Deterministic" as const,
        explanation,
        evidence: ["Literal original quote / SOURCE-123 / «no translation»"],
      };
      const before = structuredClone(original);
      const spanish = deterministicReviewFindingInLanguage(original, "Spanish");
      expect(spanish.explanation).not.toBe(explanation);
      const status = explanation.match(
        /^Section '.+' is marked (Complete|Approved) but is empty\.$/s,
      )?.[1];
      if (status) {
        expect(spanish.explanation).toContain(
          status === "Complete" ? "Completa" : "Aprobada",
        );
        expect(spanish.explanation).not.toContain(` ${status} `);
      }
      const referenceType = explanation.match(
        / contains unknown (.+) references: /,
      )?.[1];
      if (referenceType) {
        const labels: Record<string, string> = {
          requirement: "requisito",
          dependency: "dependencia",
          risk: "riesgo",
          "open-question": "pregunta pendiente",
          "affected-requirement": "requisito afectado",
          "source-requirement": "requisito de origen",
        };
        expect(spanish.explanation).toContain(
          `de tipo ${labels[referenceType]}: `,
        );
        expect(spanish.explanation).not.toContain(`de tipo ${referenceType}: `);
      }
      expect(spanish.evidence).toEqual(original.evidence);
      const english = deterministicReviewFindingInLanguage(spanish, "English");
      expect(english).toEqual(original);
      expect(deterministicReviewFindingInLanguage(english, "Spanish")).toEqual(
        spanish,
      );
      expect(original).toEqual(before);
      expect(spanish.source).toBe("Deterministic");
      expect(spanish.findingId).toBe(original.findingId);
      expect(spanish.status).toBe(original.status);
    },
  );

  it("authors readiness in the requested response language independently of the next BRD language", () => {
    const original = createDemoStarterProject();
    const before = structuredClone(original);
    const result = runDemoAction(original, "analyze-readiness", {
      responseLanguage: "Spanish",
    });
    expect(result.metadata.outputLanguage).toBe("English");
    expect(result.readiness!.confirmedInformation[0]).toMatch(/^Se reutiliza/);
    expect(result.readiness!.missingStakeholders[0]).toMatch(
      /^No se ha confirmado/,
    );
    expect(result.readiness!.clarificationQuestions[0]).toMatchObject({
      questionId: "cq-retention",
      question: expect.stringMatching(/^¿Cuándo/),
      affectedSection: "Requisitos de datos",
      priority: "Critical",
      targetRole: "Product Owner",
      sourceReferences: [],
    });
    const architect = result.clarificationQuestions.find(
      (entry) =>
        entry.targetRole === "Solutions Architect" &&
        entry.purpose === "Stakeholder input",
    )!;
    expect(architect.rationale).toContain(
      "Recoge la aportación de Solutions Architect",
    );
    expect(architect.affectedSection).toBe(
      "Requisitos del servicio de negocio y no funcionales",
    );
    expect(
      result.clarificationQuestions.find(
        (entry) => entry.purpose === "Contradiction",
      )!.rationale,
    ).toMatch(/^Las fuentes discrepan/);
    expect(result.sources).toEqual(before.sources);
    expect(result.prd).toBeNull();
    expect(result.approvals).toEqual([]);
    expect(original).toEqual(before);

    const spanishMetadata = createDemoStarterProject();
    spanishMetadata.metadata.outputLanguage = "Spanish";
    const english = runDemoAction(spanishMetadata, "analyze-readiness", {
      responseLanguage: "English",
    });
    expect(english.readiness!.confirmedInformation[0]).toMatch(
      /^One dossier_id/,
    );
    expect(
      english.clarificationQuestions.find(
        (entry) => entry.questionId === "cq-core-problem",
      )!.question,
    ).toMatch(/^What business/);
    expect(english.metadata.outputLanguage).toBe("Spanish");
  });

  it("does not rewrite existing saved readiness, provider prose, or human decisions", () => {
    const saved = createDemoStarterProject();
    saved.readiness = createDemoProject().readiness;
    saved.clarificationQuestions = structuredClone(
      saved.readiness!.clarificationQuestions,
    );
    const savedQuestion = structuredClone(saved.clarificationQuestions[0]);
    const result = runDemoAction(saved, "analyze-readiness", {
      responseLanguage: "Spanish",
    });
    expect(result.readiness!.confirmedInformation).toEqual(
      saved.readiness!.confirmedInformation,
    );
    expect(result.clarificationQuestions[0]).toEqual(savedQuestion);
    const provider = structuredClone(createDemoProject().readiness!);
    provider.confirmedInformation = [
      "Customer original policy / DOC-99 / do not translate",
    ];
    provider.clarificationQuestions[0]!.question = "Original provider question";
    const live = runDemoAction(
      createDemoStarterProject(),
      "analyze-readiness",
      { responseLanguage: "Spanish", readiness: provider },
    );
    expect(live.readiness!.confirmedInformation).toEqual(
      provider.confirmedInformation,
    );
    expect(live.clarificationQuestions[0]!.question).toBe(
      "Original provider question",
    );
    const human = runDemoAction(result, "answer-clarification", {
      responseLanguage: "Spanish",
      questionId: "cq-retention",
      response: "My exact original answer",
      disposition: "Answered",
    });
    expect(human.clarificationAnswers.at(-1)!.response).toBe(
      "My exact original answer",
    );
  });

  it("localizes frozen authored fields while keeping every evidence quote and canonical identifier exact", () => {
    const readiness = createDemoProject().readiness!;
    readiness.clarificationQuestions[0]!.sourceReferences = structuredClone(
      createDemoProject().prd!.requirements[0]!.sourceReferences,
    );
    const original = structuredClone(readiness);
    const spanish = demoReadinessInLanguage(readiness, "Spanish");
    expect(spanish.clarificationQuestions[0]!.sourceReferences).toEqual(
      original.clarificationQuestions[0]!.sourceReferences,
    );
    expect(readiness).toEqual(original);
    expect(demoReadinessInLanguage(spanish, "English")).toEqual(original);
    const finding = createDemoProject().reviewFindings[0]!;
    const translated = demoReviewFindingInLanguage(finding, "Spanish");
    expect(translated.explanation).toMatch(/^Las fuentes del piloto/);
    expect(translated.proposedRemediation).toMatch(/^Confirma la decisión/);
    expect(translated.affectedSection).toBe("Requisitos de datos");
    expect(translated.evidence).toEqual(finding.evidence);
    expect(translated.findingId).toBe(finding.findingId);
    expect(translated.source).toBe(finding.source);
    expect(demoReviewFindingInLanguage(translated, "English")).toEqual(finding);
    expect(operationNarrative("Customer original rule", "Spanish")).toBe(
      "Customer original rule",
    );
  });

  it("quotes unknown source conflict and blocker details with localized wrappers without mutating originals", () => {
    const project = createDemoStarterProject();
    project.readiness = createDemoProject().readiness;
    project.readiness!.contradictions = [
      "Policy A says 30; Policy B says 90 / original",
    ];
    project.readiness!.criticalBlockers = [
      "Customer original blocker / SOURCE-123",
    ];
    const before = structuredClone(project.readiness);
    enrichReadinessIntake(project, "Spanish");
    refreshIntakeBlockers(project, "Spanish");
    const conflict = project.clarificationQuestions.find(
      (entry) => entry.questionId === "cq-source-conflict-1",
    )!;
    expect(conflict.question).toContain(
      "Texto original: «Policy A says 30; Policy B says 90 / original»",
    );
    const blocker = project.clarificationQuestions.find(
      (entry) => entry.questionId === project.intakeBlockers[0]!.questionId,
    )!;
    expect(blocker.question).toContain(
      "Texto original: «Customer original blocker / SOURCE-123»",
    );
    expect(blocker.affectedSection).toBe("Contexto de negocio y alcance");
    expect(blocker.rationale).toMatch(/^Registra una resolución humana/);
    expect(project.intakeBlockers[0]!.description).toBe(
      "Customer original blocker / SOURCE-123",
    );
    expect(project.readiness!.contradictions).toEqual(before!.contradictions);
    expect(operationQuotedDetail("Customer original rule", "English")).toBe(
      "Original text: “Customer original rule”",
    );
    const questionBefore = structuredClone(blocker);
    refreshIntakeBlockers(project, "English");
    expect(
      project.clarificationQuestions.find(
        (entry) => entry.questionId === blocker.questionId,
      ),
    ).toEqual(questionBefore);
  });

  it("preserves contributor names and role enums in newly authored stakeholder questions", () => {
    const stakeholder = {
      stakeholderId: "stakeholder-user-1",
      name: "Risk or Control Reviewer / Original name",
      targetRole: "Risk or Control Reviewer" as const,
      inputStatus: "Pending" as const,
      response: "Exact contribution",
      updatedAt: createDemoProject().metadata.updatedAt,
    };
    const question = stakeholderQuestion("project-1", stakeholder, "Spanish");
    expect(question.question).toMatch(
      /^Risk or Control Reviewer \/ Original name: ¿Qué políticas/,
    );
    expect(question.targetRole).toBe("Risk or Control Reviewer");
    expect(question.rationale).toContain("Risk or Control Reviewer");
    expect(question.affectedSection).toBe("Riesgos y controles");
    expect(stakeholder.response).toBe("Exact contribution");
  });

  it("uses the response language for a new demo review and revision reason while preserving the BRD prose language", () => {
    const original = createDemoProject();
    original.reviewFindings = [];
    original.workflowRuns.at(-1)!.state = "DETERMINISTIC_VALIDATION";
    const before = structuredClone(original);
    const reviewed = runDemoAction(original, "run-review", {
      responseLanguage: "Spanish",
    });
    expect(reviewed.reviewFindings[0]!.explanation).toMatch(
      /^Las fuentes del piloto/,
    );
    expect(reviewed.prd).toEqual(before.prd);
    const revised = runDemoAction(reviewed, "revise-prd", {
      responseLanguage: "Spanish",
    });
    expect(revised.prd!.language).toBe("English");
    expect(
      revised.prd!.requirements.find(
        (entry) => entry.requirementId === "REQ-FUN-003",
      )!.acceptanceCriteria[0]!.statement,
    ).toMatch(/^Given an authenticated/);
    expect(revised.prd!.changeLog.at(-1)!.reason).toMatch(
      /^Hacer que el criterio/,
    );
    expect(revised.prdVersions.at(-1)!.changeReason).toBe(
      "Revisión específica de criterios de aceptación",
    );
    expect(revised.prdVersions[0]).toEqual(before.prdVersions[0]);
    expect(original).toEqual(before);

    const spanishDocument = structuredClone(reviewed);
    spanishDocument.prd = createSpanishDemoBrd();
    const englishNarrative = runDemoAction(spanishDocument, "revise-prd", {
      responseLanguage: "English",
    });
    expect(englishNarrative.prd!.language).toBe("Spanish");
    expect(englishNarrative.prd!.changeLog.at(-1)!.reason).toMatch(
      /^Make the acceptance criterion/,
    );
    expect(
      englishNarrative.prd!.requirements.find(
        (entry) => entry.requirementId === "REQ-FUN-003",
      )!.acceptanceCriteria[0]!.statement,
    ).toMatch(/^Dado un solicitante/);
  });

  it("localizes only fresh deterministic review templates and preserves existing findings, original labels and diagnostics", () => {
    const project = createDemoProject();
    project.workflowRuns.at(-1)!.state = "GENERATED";
    const savedFindings = structuredClone(project.reviewFindings);
    project.prd!.requirements[0]!.acceptanceCriteria = [];
    project.prd!.sections[0]!.content = "";
    const result = runDemoAction(project, "run-validation", {
      responseLanguage: "Spanish",
    });
    expect(result.reviewFindings.slice(0, savedFindings.length)).toEqual(
      savedFindings,
    );
    const newFindings = result.reviewFindings.slice(savedFindings.length);
    expect(
      newFindings.find((entry) => entry.category === "Acceptance criteria")!
        .explanation,
    ).toMatch(/^REQ-FUN-001 no tiene criterios/);
    const section = newFindings.find(
      (entry) => entry.category === "Required section",
    )!;
    expect(section.explanation).toContain(
      `«${project.prd!.sections[0]!.title}»`,
    );
    expect(section.explanation).toMatch(/^La sección obligatoria/);
    expect(section.evidence).toContain(
      `Template ${project.prd!.templateId} marks this section required.`,
    );
    const provider = { ...section, source: "Model review" as const };
    expect(deterministicReviewFindingInLanguage(provider, "Spanish")).toEqual(
      provider,
    );
    const unknown = {
      ...section,
      explanation: "Unrecognized template with original customer wording",
    };
    expect(
      deterministicReviewFindingInLanguage(unknown, "Spanish").explanation,
    ).toBe(unknown.explanation);
    expect(result.sources).toEqual(project.sources);
  });

  it("records a new Spanish post-draft blocker narrative with literal human input and immutable historical BRD", () => {
    const project = createDemoProject();
    project.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    addIntakeBlockers(
      project,
      ["Customer decision / exact original description"],
      "Readiness",
    );
    const previous = structuredClone(project);
    const response = "Exact original human decision / DO NOT TRANSLATE";
    const evidence = "Exact original reviewed evidence / SOURCE-123";
    const result = resolveIntakeBlocker(project, {
      blockerId: project.intakeBlockers[0]!.blockerId,
      inputFingerprint: intakeBlockerFingerprint(project),
      response,
      evidence,
      confirmed: true,
      responseLanguage: "Spanish",
    });
    const finding = result.reviewFindings.find(
      (entry) => entry.category === "Intake decision reconciliation",
    )!;
    expect(finding.explanation).toMatch(/^La resolución humana/);
    expect(finding.explanation).toContain(
      "«Customer decision / exact original description»",
    );
    expect(finding.evidence).toEqual([
      "Customer decision / exact original description",
      response,
      evidence,
    ]);
    expect(result.prd!.language).toBe("English");
    expect(result.prd!.sections.map((entry) => entry.content)).toEqual(
      previous.prd!.sections.map((entry) => entry.content),
    );
    expect(result.prd!.changeLog.at(-1)!.reason).toMatch(
      /^Se registró una decisión humana/,
    );
    expect(result.prd!.changeLog.at(-1)!.after).toContain(response);
    expect(result.prd!.changeLog.at(-1)!.after).toContain(evidence);
    expect(result.prdVersions[0]).toEqual(previous.prdVersions[0]);
    expect(result.clarificationAnswers.at(-1)!.response).toBe(response);
    expect(result.approvals).toEqual(previous.approvals);
    expect(project).toEqual(previous);
  });
});
