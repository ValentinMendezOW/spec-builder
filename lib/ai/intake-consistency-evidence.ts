import { z } from "zod";
import {
  ReadinessAnalysisSchema,
  type CanonicalProject,
  type ReadinessAnalysis,
  type ClarificationQuestion,
} from "@/lib/schemas/canonical";
import {
  IntakeConsistencyEvidenceSchema,
  IntakeConsistencyQuestionEvidenceSchema,
  type IntakeConsistencyEvidence,
  ActiveIntakeConflictSchema,
  RecordedIntakeResolutionSchema,
} from "@/lib/schemas/intake-consistency-evidence";
import {
  assertAuthoredEnumBudget,
  buildAuthoredEvidenceCatalogue,
  evidenceHash,
  type AuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";
import {
  intakeBlockerFingerprint,
  intakeBlockerDescriptionKey,
} from "@/lib/workflow/intake-blockers";

export type RecordedIntakeResolutionChoice = {
  handle: string;
  blockerId: string;
  questionId: string;
  resolutionId: string;
  inputFingerprint: string;
  response: string;
  evidence: string;
  actorDisplayName: string;
};

/** Only the latest, audited human decision in this exact intake can be acknowledged. */
export function recordedIntakeResolutionCatalogue(
  project: CanonicalProject,
): RecordedIntakeResolutionChoice[] {
  const fingerprint = intakeBlockerFingerprint(project);
  return project.intakeBlockers.flatMap((blocker) => {
    const resolution = blocker.resolutions.at(-1);
    if (
      blocker.projectId !== project.metadata.projectId ||
      blocker.runId !== project.workflowRuns.at(-1)!.runId ||
      blocker.status !== "Resolved" ||
      !resolution ||
      resolution.inputFingerprint !== fingerprint ||
      blocker.inputFingerprint !== fingerprint ||
      !project.auditEvents.some(
        (event) =>
          event.actorType === "Human" &&
          event.projectId === blocker.projectId &&
          event.runId === blocker.runId &&
          event.actorId === resolution.actorId &&
          event.metadata.blockerId === blocker.blockerId &&
          event.metadata.resolutionId === resolution.resolutionId &&
          event.timestamp === resolution.resolvedAt,
      )
    )
      return [];
    return [
      {
        handle: `rd-${evidenceHash([blocker.blockerId, resolution.resolutionId, fingerprint]).slice(0, 24)}`,
        blockerId: blocker.blockerId,
        questionId: blocker.questionId,
        resolutionId: resolution.resolutionId,
        inputFingerprint: fingerprint,
        response: resolution.response,
        evidence: resolution.evidence,
        actorDisplayName: resolution.actorDisplayName,
      },
    ];
  });
}

export function intakeConsistencyEvidenceSchema(
  catalogue: AuthoredEvidenceCatalogue,
  recordedResolutions: readonly RecordedIntakeResolutionChoice[] = [],
) {
  const handles = catalogue.choices.map((choice) => choice.handle);
  if (new Set(handles).size !== handles.length)
    throw new Error("Consistency evidence handles must be unique.");
  const referenceHandles = handles.length
    ? z.array(z.enum(handles as [string, ...string[]])).max(50)
    : z.array(z.string().min(1).max(32)).max(0);
  const schema = IntakeConsistencyEvidenceSchema.extend({
    clarificationQuestions: z
      .array(
        IntakeConsistencyQuestionEvidenceSchema.extend({ referenceHandles }),
      )
      .max(40),
    assessments: z
      .array(
        recordedResolutions.length
          ? z.discriminatedUnion("classification", [
              ActiveIntakeConflictSchema,
              RecordedIntakeResolutionSchema.extend({
                resolutionHandle: z.enum(
                  recordedResolutions.map((choice) => choice.handle) as [
                    string,
                    ...string[],
                  ],
                ),
              }),
            ])
          : ActiveIntakeConflictSchema,
      )
      .max(40),
  }).strict();
  assertAuthoredEnumBudget(schema);
  return schema;
}

export function expandIntakeConsistencyEvidence(
  project: CanonicalProject,
  raw: IntakeConsistencyEvidence,
  catalogue: AuthoredEvidenceCatalogue,
  recordedResolutions: readonly RecordedIntakeResolutionChoice[] = recordedIntakeResolutionCatalogue(
    project,
  ),
): ReadinessAnalysis {
  return decodeIntakeConsistencyReview(
    project,
    raw,
    catalogue,
    recordedResolutions,
  ).analysis;
}

export function decodeIntakeConsistencyReview(
  project: CanonicalProject,
  raw: IntakeConsistencyEvidence,
  catalogue: AuthoredEvidenceCatalogue,
  recordedResolutions: readonly RecordedIntakeResolutionChoice[],
): {
  analysis: ReadinessAnalysis;
  activeConflictQuestions: Map<string, ClarificationQuestion>;
  criticalQuestions: Map<string, ClarificationQuestion>;
  reviewedBlockerIds: string[];
} {
  if (
    catalogue.projectId !== project.metadata.projectId ||
    evidenceHash(catalogue) !==
      evidenceHash(buildAuthoredEvidenceCatalogue(project))
  )
    throw new Error(
      "Consistency evidence no longer matches the selected sources.",
    );
  if (
    evidenceHash(recordedResolutions) !==
    evidenceHash(recordedIntakeResolutionCatalogue(project))
  )
    throw new Error(
      "Recorded human resolutions no longer match the current intake.",
    );
  const wire = intakeConsistencyEvidenceSchema(
    catalogue,
    recordedResolutions,
  ).parse(raw);
  if (
    new Set(wire.clarificationQuestions.map((question) => question.questionId))
      .size !== wire.clarificationQuestions.length
  )
    throw new Error("Consistency question identifiers must be unique.");
  const choices = new Map(
    catalogue.choices.map((choice) => [choice.handle, choice.reference]),
  );
  const { assessments, ...report } = wire;
  const questions = wire.clarificationQuestions.map(
    ({ referenceHandles, ...question }) => {
      if (new Set(referenceHandles).size !== referenceHandles.length)
        throw new Error("Consistency evidence selections must be unique.");
      const sourceReferences = referenceHandles.map((handle) => {
        const reference = choices.get(handle);
        if (!reference || !isExactReadinessReference(project, reference))
          throw new Error(
            "Consistency evidence must be a literal selected source passage.",
          );
        return structuredClone(reference);
      });
      return {
        ...question,
        projectId: project.metadata.projectId,
        status: "Open" as const,
        stakeholderId: project.stakeholderInputs.some(
          (entry) => entry.stakeholderId === question.stakeholderId,
        )
          ? question.stakeholderId
          : null,
        sourceReferences,
      };
    },
  );
  const activeConflictQuestions = new Map<string, ClarificationQuestion>();
  const activeDescriptionKeys = new Map<string, string>();
  const questionIndexes = new Set<number>();
  const reviewedBlockerIds: string[] = [];
  for (const assessment of assessments) {
    if (assessment.classification === "Active conflict") {
      const question = questions[assessment.questionIndex];
      if (
        !question ||
        question.purpose !== "Contradiction" ||
        questionIndexes.has(assessment.questionIndex) ||
        activeDescriptionKeys.has(
          intakeBlockerDescriptionKey(assessment.description),
        )
      )
        throw new Error(
          "An active conflict requires its own valid contradiction question.",
        );
      questionIndexes.add(assessment.questionIndex);
      activeDescriptionKeys.set(
        intakeBlockerDescriptionKey(assessment.description),
        question.questionId,
      );
      activeConflictQuestions.set(assessment.description, question);
    } else {
      const recorded = recordedResolutions.find(
        (choice) => choice.handle === assessment.resolutionHandle,
      );
      if (!recorded || reviewedBlockerIds.includes(recorded.blockerId))
        throw new Error(
          "Recorded observations require unique current human resolution handles.",
        );
      reviewedBlockerIds.push(recorded.blockerId);
    }
  }
  const criticalQuestions = new Map<string, ClarificationQuestion>();
  const criticalDescriptionKeys = new Set<string>();
  for (const [index, question] of questions.entries()) {
    if (question.priority !== "Critical") continue;
    const assessment = assessments.find(
      (entry) =>
        entry.classification === "Active conflict" &&
        entry.questionIndex === index,
    );
    const description =
      assessment?.classification === "Active conflict"
        ? assessment.description
        : `${question.question}\n${question.rationale}`.slice(0, 2_000);
    if (criticalDescriptionKeys.has(intakeBlockerDescriptionKey(description)))
      throw new Error("Critical decisions require unique question bindings.");
    const activeOwner = activeDescriptionKeys.get(
      intakeBlockerDescriptionKey(description),
    );
    if (activeOwner && activeOwner !== question.questionId)
      throw new Error(
        "A conflict description cannot borrow another Critical question's binding.",
      );
    if (
      project.intakeBlockers.some(
        (blocker) =>
          blocker.runId === project.workflowRuns.at(-1)!.runId &&
          intakeBlockerDescriptionKey(blocker.description) ===
            intakeBlockerDescriptionKey(description),
      )
    )
      throw new Error(
        "A new Critical decision must be distinguished from an existing blocker identity.",
      );
    criticalDescriptionKeys.add(intakeBlockerDescriptionKey(description));
    criticalQuestions.set(description, question);
  }
  const analysis = ReadinessAnalysisSchema.parse({
    ...report,
    projectId: project.metadata.projectId,
    contradictions: [...activeConflictQuestions.keys()],
    criticalBlockers: [...criticalQuestions.keys()],
    clarificationQuestions: questions,
  });
  return {
    analysis,
    activeConflictQuestions,
    criticalQuestions,
    reviewedBlockerIds,
  };
}

/** Offline fixtures simulate selecting known passages; live providers never use this codec. */
export function intakeConsistencyFixtureWire(
  readiness: ReadinessAnalysis,
  catalogue: AuthoredEvidenceCatalogue,
): IntakeConsistencyEvidence {
  const working = structuredClone(readiness);
  const assessments: {
    classification: "Active conflict";
    description: string;
    questionIndex: number;
  }[] = [];
  const addQuestion = (
    description: string,
    critical: boolean,
    contradiction: boolean,
  ): number => {
    const existing = working.clarificationQuestions.findIndex(
      (question) =>
        `${question.question} ${question.rationale}`.includes(
          description.slice(0, 100),
        ) &&
        (!contradiction || question.purpose === "Contradiction"),
    );
    if (existing >= 0) {
      if (critical)
        working.clarificationQuestions[existing]!.priority = "Critical";
      return existing;
    }
    working.clarificationQuestions.push({
      questionId: `fixture-consistency-${working.clarificationQuestions.length}`,
      projectId: readiness.projectId,
      question: description.slice(0, 1_000),
      priority: critical ? "Critical" : "High",
      affectedSection: "Business context and scope",
      affectedRequirementId: null,
      targetRole: "Product Owner",
      stakeholderId: null,
      purpose: contradiction ? "Contradiction" : "Source gap",
      sourceReferences: [],
      rationale:
        description.length > 1_000
          ? description.slice(1_000)
          : "The explicit offline fixture requires an accountable human decision.",
      status: "Open",
    });
    return working.clarificationQuestions.length - 1;
  };
  for (const description of readiness.contradictions)
    assessments.push({
      classification: "Active conflict",
      description,
      questionIndex: addQuestion(
        description,
        readiness.criticalBlockers.includes(description),
        true,
      ),
    });
  for (const description of readiness.criticalBlockers)
    addQuestion(
      description,
      true,
      readiness.contradictions.includes(description),
    );
  const {
    contradictions: _conflicts,
    criticalBlockers: _blockers,
    ...report
  } = working;
  void _conflicts;
  void _blockers;
  return IntakeConsistencyEvidenceSchema.parse({
    ...report,
    assessments,
    clarificationQuestions: working.clarificationQuestions.map(
      ({ sourceReferences, status: _status, ...question }) => {
        void _status;
        const referenceHandles = sourceReferences.map((reference) => {
          const choice = catalogue.choices.find(
            (entry) =>
              entry.reference.documentId === reference.documentId &&
              entry.reference.chunkId === reference.chunkId &&
              entry.reference.pageNumber === reference.pageNumber &&
              entry.reference.sectionHeading === reference.sectionHeading &&
              entry.reference.sourceAuthority === reference.sourceAuthority &&
              entry.reference.shortEvidenceSnippet.includes(
                reference.shortEvidenceSnippet,
              ),
          );
          if (!choice)
            throw new Error(
              "The offline consistency quotation is absent from the source catalogue.",
            );
          return choice.handle;
        });
        return {
          ...question,
          referenceHandles: [...new Set(referenceHandles)],
        };
      },
    ),
  });
}
