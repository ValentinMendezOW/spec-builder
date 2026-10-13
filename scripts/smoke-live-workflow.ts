import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { zodTextFormat } from "openai/helpers/zod";
import template from "@/config/templates/brd-standard-v1.json";
import {
  MockModelProvider,
  OpenAIModelProvider,
  LiveModelCallError,
  runLiveModelAction,
  type ModelProvider,
  type ModelRequest,
} from "@/lib/ai";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import {
  CanonicalProjectSchema,
  PRDDocumentSchema,
  type CanonicalProject,
  type ModelUsage,
  type RequirementCategory,
} from "@/lib/schemas";
import { runDemoAction } from "@/lib/workflow";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { UNTRUSTED_SOURCE_POLICY } from "@/lib/security/prompt-isolation";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const rules: {
  category: RequirementCategory;
  prefix: string;
  statement: string;
}[] = [
  {
    category: "Functional",
    prefix: "FUN",
    statement:
      "The synthetic web solution must create one request identifier for each submitted synthetic request.",
  },
  {
    category: "Functional",
    prefix: "FUN",
    statement:
      "The synthetic web solution must retrieve the same request and status when its owner resumes work using that request identifier.",
  },
  {
    category: "Data",
    prefix: "DAT",
    statement:
      "The synthetic web solution must delete synthetic request descriptions 30 days after the request is closed.",
  },
  {
    category: "Integration",
    prefix: "INT",
    statement:
      "The synthetic web solution must validate the sandbox archive JSON response and show a retryable error when that interface is unavailable.",
  },
  {
    category: "Non-functional",
    prefix: "NFR",
    statement:
      "The synthetic web solution must meet a synthetic retrieval target of P95 at or below 1.5 seconds and monthly availability of 99.9 percent.",
  },
  {
    category: "Security",
    prefix: "SEC",
    statement:
      "The synthetic web solution must permit request owners to access only their assigned synthetic requests and reject unauthorized reads.",
  },
  {
    category: "Privacy",
    prefix: "PRV",
    statement:
      "The synthetic web solution must reject real personal identifiers and credentials from this sandbox's request descriptions.",
  },
  {
    category: "Operational",
    prefix: "OPS",
    statement:
      "The synthetic web solution must route failed sandbox archive retrievals to the synthetic operations owner for follow-up.",
  },
  {
    category: "Observability",
    prefix: "OBS",
    statement:
      "The synthetic web solution must record request identifier, status, timestamp and correlation identifier without logging request descriptions or secrets.",
  },
  {
    category: "Accessibility",
    prefix: "ACC",
    statement:
      "The synthetic web solution must support keyboard navigation with labelled form fields and readable validation errors.",
  },
];
const context =
  "This is fully synthetic deployment smoke data, with no real people, customers, policies or credentials. The synthetic business problem is duplicate request records and repeated submission of descriptions. The synthetic baseline is 20 duplicates per 100 requests; the sandbox target is at most 5 per 100. This test covers web-only create/retrieve, a dummy archive interface, synthetic role access, operating controls and accessibility. Mobile, payments, real personal data, external writes and human approval are excluded. Business Analyst maps the workflow; Product Owner owns scope; Architect owns interfaces; Risk or Control Reviewer owns these synthetic controls. These sandbox rules are the complete test policy, not legal or regulatory claims. The fixture requests a concise BRD with all required template sections, valid citations, ten atomic requirements and observable criteria. No real compliance or sign-off is claimed.";

export function syntheticSmokeProject(): CanonicalProject {
  const key = randomUUID();
  const projectId = `synthetic-smoke-${key}`;
  const runId = `run-smoke-${key}`;
  const now = new Date().toISOString();
  const documentId = `source-smoke-${key}`;
  const text = [context, ...rules.map((rule) => rule.statement)].join("\n");
  const parts = [context, ...rules.map((rule) => rule.statement)];
  return CanonicalProjectSchema.parse({
    schemaVersion: "1.0",
    metadata: {
      projectId,
      name: "Synthetic deployment smoke",
      product: "Synthetic request sandbox",
      businessDomain: "Synthetic internal operations",
      businessOwner: "Synthetic business owner",
      productOwner: "Synthetic product owner",
      targetAudience: ["Synthetic request owners", "Synthetic reviewers"],
      targetRelease: "Synthetic sandbox only",
      outputLanguage: "English",
      prdTemplateId: "brd-standard-v1",
      technologyProfileId: "generic-banking-web-application-v1",
      jiraProjectKey: null,
      jiraHierarchyPreference: "Epic > Story",
      riskClassification: "Low",
      notes:
        "Named BA / SME reviewer: Synthetic reviewer\nDomain Quality Guide threshold: 75",
      scopeNotes: context,
      demoMode: false,
      createdAt: now,
      updatedAt: now,
    },
    sources: [
      {
        documentId,
        projectId,
        filename: "synthetic-smoke.md",
        mimeType: "text/markdown",
        extension: "md",
        sizeBytes: Buffer.byteLength(text),
        checksum: digest(text),
        preview: context.slice(0, 280),
        sourceType: "Business input",
        authority: "Authoritative",
        included: true,
        extractionStatus: "Extracted",
        warnings: [],
        chunks: parts.map((text, ordinal) => ({
          chunkId: `smoke-chunk-${ordinal}`,
          documentId,
          ordinal,
          text,
          shortPreview: text.slice(0, 280),
          pageNumber: null,
          sectionHeading: ordinal
            ? `Synthetic rule ${ordinal}`
            : "Synthetic context",
          checksum: digest(text),
        })),
        createdAt: now,
      },
    ],
    readiness: null,
    clarificationQuestions: [],
    clarificationAnswers: [],
    stakeholderInputs: [
      "Business Analyst",
      "Product Owner",
      "Architect",
      "Risk or Control Reviewer",
    ].map((targetRole, index) => ({
      stakeholderId: `smoke-stakeholder-${index}`,
      name: `Synthetic ${targetRole}`,
      targetRole,
      inputStatus: "Contributed",
      response:
        `${context} ${rules.map((rule) => rule.statement).join(" ")}`.slice(
          0,
          4_000,
        ),
      updatedAt: now,
    })),
    prd: null,
    prdVersions: [],
    reviewFindings: [],
    qualityReport: null,
    jiraWorkItems: [],
    approvals: [],
    workflowRuns: [
      {
        runId,
        projectId,
        state: "SOURCES_INGESTED",
        startedAt: now,
        completedAt: null,
        revisionCount: 0,
        blockedReason: null,
        transitions: [],
      },
    ],
    promptVersions: [],
    modelUsage: [],
    auditEvents: [],
  });
}
function reference(project: CanonicalProject, ordinal = 0) {
  const source = project.sources[0]!;
  const chunk = source.chunks[ordinal]!;
  return {
    documentId: source.documentId,
    chunkId: chunk.chunkId,
    pageNumber: null,
    sectionHeading: chunk.sectionHeading,
    shortEvidenceSnippet: chunk.text.slice(0, 300),
    sourceAuthority: source.authority,
  };
}
function offlineProvider(project: CanonicalProject): ModelProvider {
  return new MockModelProvider((request) => {
    if (
      request.schemaName === "readiness_analysis" ||
      request.schemaName === "intake_consistency_analysis"
    )
      return {
        analysisId: "synthetic-readiness",
        projectId: project.metadata.projectId,
        confirmedInformation: [context],
        missingInformation: [],
        contradictions: [],
        ambiguities: [],
        unsupportedAssumptions: [],
        missingStakeholders: [],
        missingNonFunctionalAreas: [],
        clarificationQuestions: [],
        criticalBlockers: [],
        nonBlockingGaps: [],
        recommendedSourceAdditions: [],
        analyzedAt: new Date().toISOString(),
      };
    if (request.schemaName === "clarification_answer_suggestion")
      return {
        suggestion: context,
        basis: "Source-backed",
        rationale:
          "The synthetic context explicitly states the sandbox problem, scope and success target.",
        sourceReferences: [reference(project)],
      };
    if (request.schemaName === "model_review")
      return {
        findings: [],
        summary: "Offline fixture validation only; no human approval.",
      };
    if (request.schemaName !== "prd_document")
      throw new Error("UNEXPECTED_SMOKE_STAGE");
    const requirements = rules.map((rule, index) => ({
      requirementId: `REQ-${rule.prefix}-${String(index + 1).padStart(3, "0")}`,
      category: rule.category,
      title: `Synthetic ${rule.category} rule`,
      requirementStatement: rule.statement,
      rationale:
        "This explicit synthetic rule is required for the sandbox scope.",
      priority: "High",
      status: "Proposed",
      owner: "Synthetic product owner",
      sourceReferences: [reference(project, index + 1)],
      inference: false,
      confidenceLabel: "High",
      acceptanceCriteria: [
        {
          criterionId: `AC-SYN-${index + 1}`,
          statement: `Given the synthetic sandbox fixture, when the rule is exercised, then verify: ${rule.statement}`,
          given: "The synthetic sandbox fixture",
          when: "The documented rule is exercised",
          then: rule.statement,
          reviewStatus: "Draft",
        },
      ],
      dependencies: [],
      relatedRisks: [],
      openQuestions: [],
      proposedJiraGrouping: "Synthetic sandbox",
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
    }));
    const document = PRDDocumentSchema.parse({
      documentId: "synthetic-document",
      projectId: project.metadata.projectId,
      title: "Synthetic sandbox BRD",
      version: "0.1",
      status: "Draft",
      language: "English",
      templateId: "brd-standard-v1",
      promptVersion: "brd-authoring-v3",
      generatedBy: "Offline synthetic fixture",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sections: template.sections.map((section) => ({
        sectionId: section.id,
        title: section.title,
        order: section.order,
        requirementLevel:
          section.requirementLevel === "required"
            ? "Required"
            : section.requirementLevel === "recommended"
              ? "Recommended"
              : "Optional",
        status: "Complete",
        content: context,
        requirementIds: requirements.map((rule) => rule.requirementId),
        sourceReferences: [reference(project)],
      })),
      objectives: [],
      stakeholders: [],
      userJourneys: [],
      requirements,
      dependencies: [],
      risks: [],
      openQuestions: [],
      decisions: [],
      sourceAppendix: [project.sources[0]!.documentId],
      changeLog: [],
      approval: null,
    });
    const { changeLog: _log, ...output } = document;
    void _log;
    return output;
  });
}

export type SmokeSummary = {
  status: "completed" | "needs_clarification" | "failed";
  mode: "live" | "offline";
  runId: string;
  calls: number;
  maximumCalls: number;
  metrics: ModelUsage[];
  errorCode: string | null;
  criticalFindings: number;
  approvals: number;
  exportAllowed: boolean;
  databaseWrites: 0;
  externalWrites: 0;
};
export async function runSyntheticWorkflowSmoke(options: {
  archiveRoot: string;
  offline?: boolean;
  provider?: ModelProvider;
}): Promise<SmokeSummary> {
  let project = syntheticSmokeProject();
  const mode = options.offline ? "offline" : "live";
  const runId = project.workflowRuns[0]!.runId;
  const directory = path.join(options.archiveRoot, runId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const save = (name: string, value: unknown) =>
    writeFile(
      path.join(directory, name),
      `${JSON.stringify(value, null, 2)}\n`,
      { mode: 0o600 },
    );
  await save("synthetic-input.json", {
    synthetic: true,
    databaseMutation: false,
    fixture: project,
  });
  const underlying =
    options.provider ??
    (options.offline
      ? offlineProvider(project)
      : OpenAIModelProvider.fromEnv());
  let calls = 0;
  const metrics: ModelUsage[] = [];
  const provider: ModelProvider = {
    name: "Bounded synthetic workflow smoke",
    async generate<T>(request: ModelRequest<T>) {
      if (calls >= 6)
        throw Object.assign(new Error("SMOKE_CALL_BUDGET_EXCEEDED"), {
          code: "SMOKE_CALL_BUDGET_EXCEEDED",
        });
      const ordinal = ++calls;
      const budget =
        request.workflowStep === "authoring"
          ? 30_000
          : request.schemaName === "clarification_answer_suggestion"
            ? 1_500
            : request.workflowStep === "review"
              ? 10_000
              : 8_000;
      const bounded = {
        ...request,
        maxOutputTokens: Math.min(request.maxOutputTokens ?? budget, budget),
      };
      const schema = zodTextFormat(request.schema, request.schemaName).schema;
      await save(`${ordinal}-request.json`, {
        synthetic: true,
        projectId: request.projectId,
        runId: request.runId,
        workflowStep: request.workflowStep,
        promptVersion: request.promptVersion,
        maxOutputTokens: bounded.maxOutputTokens,
        systemPrompt: request.systemPrompt,
        input: request.input,
        outputSchema: schema,
        hashes: {
          prompt: digest(request.systemPrompt),
          input: digest(request.input),
          outputSchema: digest(JSON.stringify(schema)),
          effectiveInstructions: digest(
            `${request.systemPrompt}\n\n${UNTRUSTED_SOURCE_POLICY}`,
          ),
        },
      });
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
  let status: SmokeSummary["status"] = "completed";
  let errorCode: string | null = null;
  try {
    project = await runLiveModelAction(project, "analyze-readiness", provider);
    const question = project.clarificationQuestions.find(
      (question) => question.status === "Open",
    );
    if (!question)
      throw Object.assign(new Error("SMOKE_NO_DISCOVERY_QUESTION"), {
        code: "SMOKE_NO_DISCOVERY_QUESTION",
      });
    const suggestion = await suggestClarificationAnswer(
      project,
      question,
      provider,
    );
    await save("answer-suggestion.json", {
      humanReviewRequired: suggestion.humanReviewRequired,
      suggestion,
    });
    // Supplied synthetic fixture inputs exercise clarification plumbing; they never approve a document.
    const answer =
      `${context} ${rules.map((rule) => rule.statement).join(" ")}`.slice(
        0,
        4_000,
      );
    for (const question of project.clarificationQuestions.filter(
      (question) => question.status === "Open",
    ))
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response: answer,
        actorDisplayName: "Synthetic harness input; not human approval",
      });
    if (project.workflowRuns.at(-1)?.state !== "READY_TO_GENERATE")
      status = "needs_clarification";
    else {
      project = await checkIntakeConsistency(project, provider);
      if (project.workflowRuns.at(-1)?.state !== "READY_TO_GENERATE")
        status = "needs_clarification";
      else {
        project = await runLiveModelAction(project, "generate-prd", provider);
        project = runDemoAction(project, "run-validation");
        project = await runLiveModelAction(project, "run-review", provider);
      }
    }
    if (
      project.approvals.length ||
      project.prd?.approval ||
      evaluateCanonicalExportApproval(project).allowed
    )
      throw Object.assign(new Error("SMOKE_APPROVAL_INVARIANT"), {
        code: "SMOKE_APPROVAL_INVARIANT",
      });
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
          : "SMOKE_INTERNAL_ERROR";
    const safeCodes = new Set([
      "CONFIGURATION_ERROR",
      "TIMEOUT",
      "PROVIDER_ERROR",
      "MALFORMED_OUTPUT",
      "MODEL_INPUT_TOO_LARGE",
      "CONFLICT",
      "SMOKE_CALL_BUDGET_EXCEEDED",
      "SMOKE_NO_DISCOVERY_QUESTION",
      "SMOKE_APPROVAL_INVARIANT",
    ]);
    errorCode = safeCodes.has(candidate) ? candidate : "SMOKE_INTERNAL_ERROR";
  }
  for (const usage of project.modelUsage) {
    const index = metrics.findIndex((metric) => metric.callId === usage.callId);
    if (index >= 0) metrics[index] = usage;
  }
  await save("canonical-output.json", project);
  const summary: SmokeSummary = {
    status,
    mode,
    runId,
    calls,
    maximumCalls: 6,
    metrics,
    errorCode,
    criticalFindings: project.reviewFindings.filter(
      (finding) => finding.status === "Open" && finding.severity === "Critical",
    ).length,
    approvals: project.approvals.length,
    exportAllowed: evaluateCanonicalExportApproval(project).allowed,
    databaseWrites: 0,
    externalWrites: 0,
  };
  await save("summary.json", summary);
  return summary;
}

async function main() {
  const offline = process.argv.includes("--offline");
  const summary = await runSyntheticWorkflowSmoke({
    offline,
    archiveRoot:
      process.env.SMOKE_ARCHIVE_ROOT ?? "/data/synthetic-workflow-smokes",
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
        errorCode: "SMOKE_STARTUP_ERROR",
        databaseWrites: 0,
        externalWrites: 0,
      }),
    );
    process.exitCode = 1;
  });
