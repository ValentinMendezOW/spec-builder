import { z } from "zod";

export const WorkspaceTargetSchema = z
  .object({
    kind: z.enum([
      "source",
      "requirement",
      "section",
      "question",
      "stakeholder",
      "quality",
      "finding",
    ]),
    id: z.string().optional(),
    versionId: z.string().optional(),
    chunkId: z.string().optional(),
  })
  .strict();
export type WorkspaceTarget = z.infer<typeof WorkspaceTargetSchema>;

export const WorkspaceActionSchema = z
  .object({
    id: z.string(),
    code: z.enum([
      "add-source",
      "run-discovery",
      "resolve-conflict",
      "answer-question",
      "request-contribution",
      "attach-evidence",
      "complete-section",
      "improve-acceptance",
      "resolve-finding",
      "run-review",
      "draft-document",
      "human-approval",
      "export-document",
    ]),
    detail: z.string(),
    relevance: z.string(),
    target: WorkspaceTargetSchema,
    priority: z.number().int().nonnegative(),
  })
  .strict();
export type WorkspaceAction = z.infer<typeof WorkspaceActionSchema>;

export const WorkspaceGapSchema = z
  .object({
    id: z.string(),
    kind: z.enum([
      "source",
      "readiness",
      "question",
      "stakeholder",
      "conflict",
      "section",
      "evidence",
      "acceptance",
      "finding",
      "review",
      "approval",
    ]),
    detail: z.string(),
    target: WorkspaceTargetSchema,
    blocks: z.enum(["draft", "approval", "export", "guidance"]),
    priority: z.number().int().nonnegative(),
  })
  .strict();
export type WorkspaceGap = z.infer<typeof WorkspaceGapSchema>;

const CompletenessSchema = z
  .object({
    completed: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    percent: z.number().min(0).max(100),
  })
  .strict();
const StageSchema = z
  .object({
    id: z.enum(["discovery", "drafting", "quality", "approval", "export"]),
    status: z.enum(["complete", "current", "upcoming", "blocked"]),
  })
  .strict();

export const WorkspaceStateSchema = z
  .object({
    stages: z.array(StageSchema).length(5),
    progress: z
      .object({
        completedStages: z.number().int().min(0).max(5),
        totalStages: z.literal(5),
        percent: z.number().min(0).max(100),
      })
      .strict(),
    currentStage: StageSchema.shape.id,
    nextAction: WorkspaceActionSchema.nullable(),
    documentCompleteness: CompletenessSchema,
    requirementCompleteness: CompletenessSchema,
    gaps: z.array(WorkspaceGapSchema),
    draftPrerequisites: z.array(WorkspaceGapSchema),
    approvalBlockers: z.array(WorkspaceGapSchema),
    draftAllowed: z.boolean(),
    approvalReady: z.boolean(),
    exportDecision: z
      .object({ allowed: z.boolean(), reason: z.string() })
      .strict(),
    quality: z
      .object({
        status: z.enum(["unassessed", "provisional", "reviewed"]),
        score: z.number().min(0).max(100).nullable(),
        assessedVersion: z.string().nullable(),
        threshold: z.number().min(1).max(100),
        actions: z.array(WorkspaceActionSchema).max(3),
        criteria: z.array(
          z
            .object({
              id: z.string(),
              label: z.string(),
              numerator: z.number().nonnegative(),
              denominator: z.number().nonnegative(),
              included: z.boolean(),
              weightPercent: z.number().nonnegative(),
              contributionPercent: z.number().nonnegative(),
              calculation: z.string(),
              findingIds: z.array(z.string()),
              status: z.string(),
            })
            .strict(),
        ),
        blockingFindingIds: z.array(z.string()),
        missingEvidenceCount: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict();

export type WorkspaceState = z.infer<typeof WorkspaceStateSchema>;
