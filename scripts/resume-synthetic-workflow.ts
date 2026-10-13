import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";
import {
  OpenAIModelProvider,
  LiveModelCallError,
  runLiveModelAction,
} from "@/lib/ai";
import type { ModelProvider, ModelRequest } from "@/lib/ai/provider";
import {
  buildAuthoredEvidenceCatalogue,
  evidenceHash,
} from "@/lib/ai/authored-evidence";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import { ResolveIntakeBlockerPayloadSchema } from "@/lib/api/intake-payloads";
import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type ClarificationQuestion,
  type ModelUsage,
} from "@/lib/schemas";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";
import { UNTRUSTED_SOURCE_POLICY } from "@/lib/security/prompt-isolation";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import {
  refreshIntakeBlockers,
  resolveIntakeBlocker,
} from "@/lib/workflow/intake-blockers";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import {
  SYNTHETIC_POLICY_VERSION,
  syntheticOfflineProvider,
  syntheticQuestionAnswer,
  syntheticSmokeProject,
} from "@/scripts/smoke-live-workflow";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const purposes: ClarificationQuestion["purpose"][] = [
  "Source gap",
  "Problem challenge",
  "Scope",
  "Stakeholder input",
  "Contradiction",
];
export const SYNTHETIC_DECISION_ACTOR = {
  actorId: "reviewed-synthetic-test-input",
  actorDisplayName:
    "Reviewed synthetic contributor fixture; not document approval",
} as const;
export const SyntheticResumeDecisionSchema = z
  .object({
    synthetic: z.literal(true),
    fixtureVersion: z.literal(SYNTHETIC_POLICY_VERSION),
    runId: z.string().regex(/^run-smoke-[a-f0-9-]{36}$/),
    sourceHash: sha256,
    actor: z
      .object({
        actorId: z.literal(SYNTHETIC_DECISION_ACTOR.actorId),
        actorDisplayName: z.literal(SYNTHETIC_DECISION_ACTOR.actorDisplayName),
      })
      .strict(),
    decisions: z
      .array(
        ResolveIntakeBlockerPayloadSchema.omit({
          actorId: true,
          actorDisplayName: true,
        })
          .extend({
            sourceReferences:
              ResolveIntakeBlockerPayloadSchema.shape.sourceReferences
                .unwrap()
                .min(1),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();
const ArchivedFixtureSchema = z
  .object({
    synthetic: z.literal(true),
    fixtureVersion: z.literal(SYNTHETIC_POLICY_VERSION),
    databaseMutation: z.literal(false),
    fixture: CanonicalProjectSchema,
  })
  .strict();

function reject(code: string): never {
  throw Object.assign(new Error(code), { code });
}
function fixedMetadata(project: CanonicalProject) {
  const {
    projectId: _projectId,
    createdAt: _created,
    updatedAt: _updated,
    ...metadata
  } = project.metadata;
  void _projectId;
  void _created;
  void _updated;
  return metadata;
}
function fixedSources(project: CanonicalProject) {
  return project.sources.map(
    ({
      documentId: _document,
      projectId: _project,
      createdAt: _created,
      ...source
    }) => {
      void _document;
      void _project;
      void _created;
      return {
        ...source,
        chunks: source.chunks.map(
          ({ documentId: _chunkDocument, ...chunk }) => {
            void _chunkDocument;
            return chunk;
          },
        ),
      };
    },
  );
}

/** Refuse user projects, changed policies, altered source scope, and prior document authority. */
export function validateSyntheticResumeInput(
  fixtureInput: unknown,
  canonicalInput: unknown,
): CanonicalProject {
  const archived = ArchivedFixtureSchema.parse(fixtureInput);
  const project = CanonicalProjectSchema.parse(canonicalInput);
  const original = archived.fixture;
  const expected = syntheticSmokeProject();
  const key = original.metadata.projectId.replace(/^synthetic-smoke-/, "");
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      key,
    ) ||
    original.workflowRuns.length !== 1 ||
    original.workflowRuns[0]!.runId !== `run-smoke-${key}` ||
    original.sources.length !== 1 ||
    original.sources[0]!.documentId !== `source-smoke-${key}` ||
    original.sources[0]!.projectId !== original.metadata.projectId ||
    original.sources[0]!.chunks.some(
      (chunk) => chunk.documentId !== original.sources[0]!.documentId,
    ) ||
    JSON.stringify(fixedMetadata(original)) !==
      JSON.stringify(fixedMetadata(expected)) ||
    JSON.stringify(fixedSources(original)) !==
      JSON.stringify(fixedSources(expected))
  )
    reject("RESUME_SYNTHETIC_SCOPE_INVALID");
  if (
    project.metadata.projectId !== original.metadata.projectId ||
    project.workflowRuns.length !== 1 ||
    project.workflowRuns[0]!.runId !== original.workflowRuns[0]!.runId ||
    project.workflowRuns[0]!.projectId !== original.metadata.projectId ||
    JSON.stringify(fixedMetadata(project)) !==
      JSON.stringify(fixedMetadata(original)) ||
    JSON.stringify(project.sources) !== JSON.stringify(original.sources) ||
    project.prd ||
    project.prdVersions.length ||
    project.approvals.length ||
    project.intakeArchives.length ||
    project.reviewFindings.length ||
    project.qualityReport ||
    project.jiraWorkItems.length ||
    !project.readiness ||
    !["BLOCKED", "CLARIFICATION_REQUIRED", "READY_TO_GENERATE"].includes(
      project.workflowRuns[0]!.state,
    )
  )
    reject("RESUME_SYNTHETIC_SCOPE_INVALID");
  if (
    project.stakeholderInputs.length !== original.stakeholderInputs.length ||
    project.stakeholderInputs.some((entry) => {
      const recorded = original.stakeholderInputs.find(
        (candidate) => candidate.stakeholderId === entry.stakeholderId,
      );
      return (
        !recorded ||
        entry.name !== recorded.name ||
        entry.targetRole !== recorded.targetRole ||
        entry.inputStatus !== "Contributed" ||
        !purposes.some(
          (purpose) =>
            entry.response ===
            syntheticQuestionAnswer({ targetRole: entry.targetRole, purpose }),
        )
      );
    })
  )
    reject("RESUME_SYNTHETIC_SCOPE_INVALID");
  refreshIntakeBlockers(project);
  for (const blocker of project.intakeBlockers) {
    const expectedId = `intake-blocker-${evidenceHash([
      project.metadata.projectId,
      project.workflowRuns[0]!.runId,
      blocker.origin,
      blocker.description
        .normalize("NFKC")
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase(),
    ]).slice(0, 40)}`;
    if (
      blocker.blockerId !== expectedId ||
      blocker.questionId !== `cq-${expectedId}` ||
      blocker.resolutions.some(
        (resolution) =>
          resolution.actorId !== SYNTHETIC_DECISION_ACTOR.actorId ||
          resolution.actorDisplayName !==
            SYNTHETIC_DECISION_ACTOR.actorDisplayName ||
          resolution.artifactVersion !== null ||
          !resolution.sourceReferences.length ||
          resolution.sourceReferences.some(
            (reference) => !isExactReadinessReference(project, reference),
          ),
      )
    )
      reject("RESUME_SYNTHETIC_SCOPE_INVALID");
  }
  for (const answer of project.clarificationAnswers) {
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === answer.questionId,
    );
    const humanDecision = project.intakeBlockers
      .find((entry) => entry.questionId === answer.questionId)
      ?.resolutions.at(-1);
    const fixtureAnswer =
      question &&
      answer.response === syntheticQuestionAnswer(question) &&
      (answer.answeredBy === "Synthetic harness input; not human approval" ||
        original.stakeholderInputs.some(
          (entry) =>
            entry.name === answer.answeredBy &&
            entry.response === answer.response,
        ));
    const reviewedAnswer =
      humanDecision &&
      answer.response === humanDecision.response &&
      answer.answeredBy === SYNTHETIC_DECISION_ACTOR.actorDisplayName;
    if (
      answer.disposition !== "Answered" ||
      (!fixtureAnswer && !reviewedAnswer)
    )
      reject("RESUME_SYNTHETIC_SCOPE_INVALID");
  }
  if (project.intakeDraftOverride) reject("RESUME_DRAFT_OVERRIDE_NOT_ALLOWED");
  return project;
}

export type SyntheticResumeSummary = {
  status: "completed" | "needs_clarification" | "failed";
  verificationScope: "reviewed-synthetic-intake-consistency-authoring-review";
  mode: "live" | "offline";
  runId: string | null;
  resumeId: string;
  calls: number;
  maximumCalls: 3;
  metrics: ModelUsage[];
  errorCode: string | null;
  openBlockers: number;
  openQuestions: number;
  criticalFindings: number;
  approvals: number;
  exportAllowed: boolean;
  databaseWrites: 0;
  externalWrites: 0;
};

export async function resumeSyntheticWorkflow(options: {
  sourceArchiveDirectory: string;
  decisionsPath: string;
  archiveRoot: string;
  offline?: boolean;
  provider?: ModelProvider;
}): Promise<SyntheticResumeSummary> {
  const resumeId = `synthetic-resume-${randomUUID()}`;
  const directory = path.join(options.archiveRoot, resumeId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const save = (name: string, value: unknown) =>
    writeFile(
      path.join(directory, name),
      `${JSON.stringify(value, null, 2)}\n`,
      { mode: 0o600 },
    );
  const metrics: ModelUsage[] = [];
  let project: CanonicalProject | undefined;
  let calls = 0;
  let status: SyntheticResumeSummary["status"] = "completed";
  let errorCode: string | null = null;
  try {
    const fixtureText = await readFile(
      path.join(options.sourceArchiveDirectory, "synthetic-input.json"),
      "utf8",
    );
    const canonicalText = await readFile(
      path.join(options.sourceArchiveDirectory, "canonical-output.json"),
      "utf8",
    );
    const decisionsText = await readFile(options.decisionsPath, "utf8");
    project = validateSyntheticResumeInput(
      JSON.parse(fixtureText),
      JSON.parse(canonicalText),
    );
    const decisions = SyntheticResumeDecisionSchema.parse(
      JSON.parse(decisionsText),
    );
    const sourceCatalogue = buildAuthoredEvidenceCatalogue(project);
    if (
      decisions.runId !== project.workflowRuns[0]!.runId ||
      decisions.sourceHash !== sourceCatalogue.sourceHash
    )
      reject("RESUME_DECISION_SCOPE_MISMATCH");
    if (
      new Set(decisions.decisions.map((decision) => decision.blockerId))
        .size !== decisions.decisions.length
    )
      reject("RESUME_DUPLICATE_DECISION");
    const initial = structuredClone(project);
    // Validate the whole decision file on a clone before retaining any applied decision.
    let reviewed = project;
    for (const decision of decisions.decisions)
      reviewed = resolveIntakeBlocker(
        reviewed,
        { ...decision, ...decisions.actor },
        `corr-${resumeId}`,
      );
    project = reviewed;
    await save("resume-input.json", {
      synthetic: true,
      fixtureVersion: SYNTHETIC_POLICY_VERSION,
      sourceRunId: decisions.runId,
      inputHashes: {
        archivedFixture: hash(fixtureText),
        canonical: hash(canonicalText),
        decisions: hash(decisionsText),
      },
      sourceCatalogue,
      initial,
      decisions,
    });
    let underlying = options.provider;
    const provider: ModelProvider = {
      name: "Bounded reviewed synthetic resume",
      async generate<T>(request: ModelRequest<T>) {
        if (calls >= 3) reject("RESUME_CALL_BUDGET_EXCEEDED");
        const ordinal = ++calls;
        const budget =
          request.workflowStep === "authoring"
            ? 30_000
            : request.workflowStep === "review"
              ? 10_000
              : 8_000;
        const bounded = {
          ...request,
          maxOutputTokens: Math.min(request.maxOutputTokens ?? budget, budget),
        };
        const schema = structuredOutputFormat(
          request.schema,
          request.schemaName,
        ).schema;
        await save(`${ordinal}-request.json`, {
          synthetic: true,
          projectId: request.projectId,
          runId: request.runId,
          workflowStep: request.workflowStep,
          schemaName: request.schemaName,
          promptVersion: request.promptVersion,
          maxOutputTokens: bounded.maxOutputTokens,
          systemPrompt: request.systemPrompt,
          input: request.input,
          outputSchema: schema,
          hashes: {
            prompt: hash(request.systemPrompt),
            input: hash(request.input),
            outputSchema: hash(JSON.stringify(schema)),
            effectiveInstructions: hash(
              `${request.systemPrompt}\n\n${UNTRUSTED_SOURCE_POLICY}`,
            ),
          },
        });
        underlying ??= options.offline
          ? syntheticOfflineProvider(project!)
          : OpenAIModelProvider.fromEnv();
        const result = await underlying.generate(bounded);
        metrics.push(result.usage);
        await save(
          `${ordinal}-response.json`,
          result.ok
            ? { output: result.data, usage: result.usage }
            : {
                errorCode: result.error.code,
                retryable: result.error.retryable,
                usage: result.usage,
              },
        );
        return result;
      },
    };
    if (project.workflowRuns.at(-1)!.state !== "READY_TO_GENERATE")
      status = "needs_clarification";
    else {
      project = await checkIntakeConsistency(
        project,
        provider,
        `corr-${resumeId}`,
      );
      if (project.workflowRuns.at(-1)!.state !== "READY_TO_GENERATE")
        status = "needs_clarification";
      else {
        project = await runLiveModelAction(project, "generate-prd", provider, {
          correlationId: `corr-${resumeId}`,
        });
        project = runDemoAction(project, "run-validation", {
          correlationId: `corr-${resumeId}`,
        });
        project = await runLiveModelAction(project, "run-review", provider, {
          correlationId: `corr-${resumeId}`,
        });
      }
    }
    if (
      project.approvals.length ||
      project.prd?.approval ||
      evaluateCanonicalExportApproval(project).allowed
    )
      reject("RESUME_APPROVAL_INVARIANT");
  } catch (error) {
    status = "failed";
    if (error instanceof LiveModelCallError) {
      const rejectedCalls = [
        ...error.rejectedCalls,
        { usage: error.usage, promptRecord: error.promptRecord ?? null },
      ];
      await save("rejected-model-provenance.json", { rejectedCalls });
      for (const call of rejectedCalls) {
        const index = metrics.findIndex(
          (metric) => metric.callId === call.usage.callId,
        );
        if (index >= 0) metrics[index] = call.usage;
      }
    }
    const candidate =
      error && typeof error === "object" && "providerCode" in error
        ? String(error.providerCode)
        : error && typeof error === "object" && "code" in error
          ? String(error.code)
          : error instanceof z.ZodError
            ? "RESUME_INPUT_INVALID"
            : "RESUME_INPUT_READ_FAILED";
    const safeCodes = new Set([
      "CONFIGURATION_ERROR",
      "TIMEOUT",
      "PROVIDER_ERROR",
      "MALFORMED_OUTPUT",
      "MODEL_INPUT_TOO_LARGE",
      "CONFLICT",
      "RESUME_SYNTHETIC_SCOPE_INVALID",
      "RESUME_DRAFT_OVERRIDE_NOT_ALLOWED",
      "RESUME_DECISION_SCOPE_MISMATCH",
      "RESUME_DUPLICATE_DECISION",
      "RESUME_CALL_BUDGET_EXCEEDED",
      "RESUME_APPROVAL_INVARIANT",
      "RESUME_INPUT_INVALID",
      "RESUME_INPUT_READ_FAILED",
    ]);
    errorCode = safeCodes.has(candidate) ? candidate : "RESUME_INTERNAL_ERROR";
  }
  if (project) {
    for (const usage of project.modelUsage) {
      const index = metrics.findIndex(
        (metric) => metric.callId === usage.callId,
      );
      if (index >= 0) metrics[index] = usage;
    }
    await save("canonical-output.json", project);
  }
  const summary: SyntheticResumeSummary = {
    status,
    verificationScope: "reviewed-synthetic-intake-consistency-authoring-review",
    mode: options.offline ? "offline" : "live",
    runId: project?.workflowRuns[0]?.runId ?? null,
    resumeId,
    calls,
    maximumCalls: 3,
    metrics,
    errorCode,
    openBlockers:
      project?.intakeBlockers.filter((blocker) => blocker.status === "Open")
        .length ?? 0,
    openQuestions:
      project?.clarificationQuestions.filter(
        (question) => question.status === "Open",
      ).length ?? 0,
    criticalFindings:
      project?.reviewFindings.filter(
        (finding) =>
          finding.status === "Open" && finding.severity === "Critical",
      ).length ?? 0,
    approvals: project?.approvals.length ?? 0,
    exportAllowed: project
      ? evaluateCanonicalExportApproval(project).allowed
      : false,
    databaseWrites: 0,
    externalWrites: 0,
  };
  await save("summary.json", summary);
  return summary;
}

function arg(name: string): string {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value || value.startsWith("--")) reject("RESUME_INPUT_REQUIRED");
  return value;
}
async function main() {
  const summary = await resumeSyntheticWorkflow({
    sourceArchiveDirectory: arg("--source-archive"),
    decisionsPath: arg("--decisions"),
    archiveRoot:
      process.env.SMOKE_RESUME_ARCHIVE_ROOT ??
      "/data/synthetic-workflow-resumes",
    offline: process.argv.includes("--offline"),
  });
  console.log(JSON.stringify(summary));
  if (summary.status !== "completed") process.exitCode = 1;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  void main().catch(() => {
    console.log(
      JSON.stringify({
        status: "failed",
        errorCode: "RESUME_STARTUP_ERROR",
        calls: 0,
        maximumCalls: 3,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      }),
    );
    process.exitCode = 1;
  });
