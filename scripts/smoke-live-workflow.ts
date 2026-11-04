import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";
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
  type ClarificationQuestion,
  type ModelUsage,
  type RequirementCategory,
} from "@/lib/schemas";
import { runDemoAction } from "@/lib/workflow";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { UNTRUSTED_SOURCE_POLICY } from "@/lib/security/prompt-isolation";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const SYNTHETIC_POLICY_VERSION = "2.0.0";
const rules: {
  category: RequirementCategory;
  prefix: string;
  statement: string;
}[] = [
  {
    category: "Functional",
    prefix: "FUN",
    statement:
      "The synthetic web solution must create one request identifier per owner and idempotency key while that mapping exists, returning the same identifier for a same-description replay and HTTP 409 for a changed description within that mapping lifetime.",
  },
  {
    category: "Functional",
    prefix: "FUN",
    statement:
      "The synthetic web solution must return the assigned owner's stored request and Open or Closed status, and allow only that owner to close an Open request with an immutable UTC closedAt timestamp.",
  },
  {
    category: "Data",
    prefix: "DAT",
    statement:
      "The synthetic web solution must delete request descriptions and idempotency mappings at closedAt plus 30 days UTC, return HTTP 410 for an owner's expired request, and delete remaining request metadata at closedAt plus 90 days UTC.",
  },
  {
    category: "Integration",
    prefix: "INT",
    statement:
      "The synthetic web solution must validate both read-only sandbox interface contracts, fail closed when the identity directory is unavailable, and return a retryable HTTP 503 with a correlation identifier when the archive response is unavailable or invalid.",
  },
  {
    category: "Non-functional",
    prefix: "NFR",
    statement:
      "The synthetic web solution must meet a synthetic retrieval target of P95 at or below 1.5 seconds at 100 concurrent sandbox clients and 10 reads per second, monthly availability of 99.9 percent including planned outages, recovery within 60 minutes, and zero loss of acknowledged requests.",
  },
  {
    category: "Security",
    prefix: "SEC",
    statement:
      "The synthetic web solution must permit OWNER_A and OWNER_B to read or close only their assigned requests, return HTTP 404 for another owner's identifier, and permit OPS_A to see incident metadata only.",
  },
  {
    category: "Privacy",
    prefix: "PRV",
    statement:
      "The synthetic web solution must accept only the exact descriptions 'Synthetic request A' and 'Synthetic request B' and reject every other description or extra input field with HTTP 400 before persistence, echoing or logging.",
  },
  {
    category: "Operational",
    prefix: "OPS",
    statement:
      "The synthetic web solution must create one metadata-only incident for the first archive failure per request in a ten-minute window and assign it to Synthetic App Owner for acknowledgment within 15 minutes.",
  },
  {
    category: "Observability",
    prefix: "OBS",
    statement:
      "The synthetic web solution must record request identifier, status, UTC event time and correlation identifier without descriptions or secrets, and delete each audit event 90 days after its event time.",
  },
  {
    category: "Accessibility",
    prefix: "ACC",
    statement:
      "The synthetic web solution must let keyboard-only users create, resume and close a request with labelled controls, visible focus, and a screen-reader announced error that names the affected field.",
  },
];
const context =
  "This is handcrafted synthetic sandbox policy, with no real people, customers, credentials or legal claims. Its business problem is duplicate records created when an owner retries a timed-out submission. A 100-submission fixture contains 80 distinct owner/key pairs and 20 exact replays: the current naive process creates 100 records, including 20 duplicates. The target is at most five duplicates per 100 submissions; the chosen idempotency contract produces 80 records and zero replay duplicates. Training alone was rejected because it cannot prevent a network retry. The sandbox covers web-only create, resume and close, two read-only mock integrations, synthetic access, retention, operations and accessibility. Mobile, payments, free text, real identity federation, external connector writes, target architecture and code delivery are excluded. Human document approval is excluded from smoke execution only; real export retains the application's human approval gate. This policy defines test targets, never claims measured service performance or sign-off.";

const policy = {
  scope:
    "Synthetic Product Owner owns scope and lifecycle; Synthetic App Owner represents request owners and owns measurement and operations; Synthetic Solutions Architect owns interfaces and service targets; Synthetic Risk Control Assurer owns privacy and control review. The last role is the named requirements quality reviewer with a threshold of 75. These four named contributors authored this fixture policy; none has approved a generated document. Fixture reference date is 2026-10-13 and sandbox acceptance target is 2026-10-20.",
  lifecycle:
    "A logical request is one generation of a server-resolved owner alias and client idempotency key while its mapping exists. OWNER_A and OWNER_B each have keys key-1 through key-40. Within that lifetime, same owner/key/description replay returns the original identifier and current status without a new record; changed description returns 409. Different keys or owners create separate requests even with equal descriptions. Create starts Open. Assigned owner alone closes it; repeated close returns the unchanged Closed record. closedAt is immutable UTC; reopening is excluded.",
  retention:
    "An Open request does not expire. At closedAt plus 30 days UTC, its description and owner/key mapping are deleted without a grace period; the owner's subsequent read returns 410. A purged key may create a new logical generation, never a replay of the expired one. Non-content request metadata is deleted at closedAt plus 90 days; that old identifier then returns 404. Each metadata-only audit event expires 90 days after its own event time. A failed deletion blocks description access immediately and alerts Synthetic Risk Control Assurer; it cannot extend retention.",
  identity:
    "Mock integration one is a read-only sandbox identity directory owned by Synthetic Solutions Architect. GET /sandbox/identity/{principal} returns exactly {principal,ownerAlias,role}: OWNER_A and OWNER_B map to their matching alias and Request owner; OPS_A maps to a null ownerAlias and Operations. Unknown principal, mismatched mapping, extra fields, invalid JSON or a two-second timeout denies access with 403. Principals are fixed sandbox fixtures, not real credentials. Caller ownership comes from this fixture directory, never a client-supplied owner field. No cached permission widening is allowed.",
  archive:
    "Mock integration two is a read-only archive metadata sidecar owned by Synthetic Solutions Architect. GET /sandbox/archive/{requestId} returns exactly {archiveId,requestId,available,capturedAt}; archiveId is ARCHIVE_1, requestId matches the requested local record, available is boolean and capturedAt is UTC ISO time. The local store is authoritative for description and status; the sidecar contains no description and cannot change local state. False availability, a mismatched ID, extra or missing fields, invalid JSON, 404, or a two-second timeout returns retryable 503 plus correlationId. No archive or directory writes occur.",
  service:
    "Synthetic service targets use 100 concurrent sandbox clients across the two owner aliases, ten valid reads per second and 1000 completed reads; end-to-end P95 must be at most 1.5 seconds with directory and sidecar available. Availability is successful valid reads divided by scheduled valid probes over a calendar month, including planned outages, with target 99.9 percent. Recovery target is 60 minutes from a declared incident with zero acknowledged requests lost; acknowledgment follows durable local save. Synthetic Solutions Architect owns the measurement and restore rehearsal. These are acceptance targets, not observed smoke results.",
  privacy:
    "Create accepts exactly description and idempotencyKey; descriptions are the exact case-sensitive strings Synthetic request A or Synthetic request B and keys are key-1 through key-40. Other values, real identifiers, credentials, unknown fields or client-supplied ownership return 400 INVALID_SYNTHETIC_INPUT before saving, echoing or logging the rejected content. Fixed principal aliases and metadata are Synthetic internal classification. Owner reads of another owner's ID return 404 without disclosing existence; OPS_A can see incident metadata but no request description. Synthetic Risk Control Assurer owns these controls.",
  operations:
    "After the first sidecar failure for a request in a ten-minute window, a local metadata-only incident is assigned to Synthetic App Owner with a 15-minute acknowledgment target; repeats reuse that incident. The owner may retry up to three times manually with the same request identifier and idempotency key. No automatic or external retry write occurs. The local request/status is preserved during failure, and successful retry resumes it. The synthetic support window is 24x7 for this acceptance fixture. Audit fields are requestId, status, UTC eventTime and correlationId only.",
  acceptance:
    "Synthetic App Owner measures the 100-case fixture: 80 distinct owner/key submissions and 20 same-description replays must yield 80 identifiers and zero duplicate logical records; changed-description replay must return 409 without a new record. Owner isolation, 30/90-day clock boundaries, directory deny, sidecar 503/retry, rejected input and keyboard create/resume/close are separate observable acceptance checks. Synthetic Solutions Architect owns valid and invalid interface fixtures and recovery/load measurements. The named control reviewer owns the Quality Guide threshold of 75 and future human sign-off; this harness performs neither that approval nor real target-application tests.",
  quality:
    "The synthetic Domain Quality Guide assigns 0-20 integer points each for source traceability, atomic requirements, observable acceptance criteria, scope clarity and control coverage, totaling 100. Named reviewer records the score with justification and source or finding links. Passing needs at least 75 and no Open Critical finding. This smoke assigns neither a human score nor approval.",
  dependencies:
    "The identity mappings, read-only sidecar response fixtures and 100-case submission dataset are synthetic prerequisites owned by Synthetic Solutions Architect and marked Ready on 2026-10-13 before sandbox acceptance. The local sandbox data store for request records, incident metadata and audit events is the only writable system; external writes, real federation and production release are excluded. An archive outage has Low residual risk with 503, preserved state and App Owner incident follow-up. Unsafe input admission has Low residual risk with the exact allowlist and control-owner checks. A missed deletion has Low residual risk only with blocked reads, immediate control alert and timely deletion verification.",
  glossary:
    "Logical request means one owner/key generation during its mapping lifetime; replay means that same generation and description; duplicate means more than one identifier for that generation. Key reuse after purge creates a distinct generation. Owner aliases are OWNER_A and OWNER_B; OPS_A is the metadata-only operations actor. Sidecar is the read-only archive metadata mock. P95 is the 95th percentile of the stated sample; RTO is recovery time and RPO is acknowledged-data loss. Closed is terminal; expired is the 30-day description deletion boundary.",
} as const;

const rolePolicyKeys = {
  "App Owner": ["lifecycle", "operations", "acceptance", "dependencies"],
  "Product Owner": ["scope", "lifecycle", "retention", "acceptance", "quality"],
  "Solutions Architect": ["identity", "archive", "service", "dependencies"],
  "Risk Control Assurer": ["retention", "privacy", "operations", "quality"],
} as const;

export function syntheticQuestionAnswer(
  question: Pick<ClarificationQuestion, "targetRole" | "purpose">,
): string {
  const lead =
    question.purpose === "Problem challenge"
      ? "The need is retry-created duplicate logical requests, rather than detecting equal description text. The 100-case baseline and rejected training alternative establish the chosen scope."
      : question.purpose === "Scope"
        ? "The release is the specified synthetic web create/resume/close sandbox and its two read-only mocks; excluded capabilities remain excluded."
        : "The accountable synthetic contributor supplies the following already-authored policy facts; they are test inputs and do not approve a generated BRD.";
  const response = [
    lead,
    context,
    ...(
      rolePolicyKeys[question.targetRole as keyof typeof rolePolicyKeys] ??
      (["scope"] as const)
    ).map((key) => policy[key]),
  ].join("\n");
  if (response.length > 4_000)
    throw Object.assign(
      new Error("Synthetic fixture answer exceeds its canonical limit."),
      { code: "SMOKE_FIXTURE_INVALID" },
    );
  return response;
}

export function syntheticSmokeProject(): CanonicalProject {
  const key = randomUUID();
  const projectId = `synthetic-smoke-${key}`;
  const runId = `run-smoke-${key}`;
  const now = new Date().toISOString();
  const documentId = `source-smoke-${key}`;
  const parts = [
    context,
    ...rules.map((rule) => rule.statement),
    ...Object.values(policy),
  ];
  const text = parts.join("\n");
  return CanonicalProjectSchema.parse({
    schemaVersion: "1.0",
    metadata: {
      projectId,
      name: "Synthetic deployment smoke",
      product: "Synthetic request sandbox",
      businessDomain: "Synthetic internal operations",
      businessOwner: "Synthetic App Owner",
      productOwner: "Synthetic Product Owner",
      targetAudience: ["Synthetic request owners", "Synthetic reviewers"],
      targetRelease: "Synthetic sandbox acceptance on 2026-10-20",
      outputLanguage: "English",
      prdTemplateId: "brd-standard-v1",
      technologyProfileId: "generic-banking-web-application-v1",
      jiraProjectKey: null,
      jiraHierarchyPreference: "Epic > Story",
      riskClassification: "Low",
      notes:
        "Named requirements reviewer: Synthetic Risk Control Assurer\nDomain Quality Guide threshold: 75",
      scopeNotes: context,
      demoMode: false,
      createdAt: now,
      updatedAt: now,
    },
    sources: [
      {
        documentId,
        projectId,
        filename: "synthetic-smoke-policy-v2.md",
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
          sectionHeading:
            ordinal === 0
              ? "Synthetic context"
              : ordinal <= rules.length
                ? `Synthetic rule ${ordinal}`
                : `Synthetic policy: ${Object.keys(policy)[ordinal - rules.length - 1]}`,
          checksum: digest(text),
        })),
        createdAt: now,
      },
    ],
    readiness: null,
    clarificationQuestions: [],
    clarificationAnswers: [],
    stakeholderInputs: (
      [
        "App Owner",
        "Product Owner",
        "Solutions Architect",
        "Risk Control Assurer",
      ] as const
    ).map((targetRole, index) => ({
      stakeholderId: `smoke-stakeholder-${index}`,
      name: `Synthetic ${targetRole}`,
      targetRole,
      inputStatus: "Contributed",
      response: syntheticQuestionAnswer({
        targetRole,
        purpose: "Stakeholder input",
      }),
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
export function syntheticOfflineProvider(
  project: CanonicalProject,
): ModelProvider {
  return new MockModelProvider((request) => {
    if (
      request.schemaName === "readiness_analysis" ||
      request.schemaName === "intake_consistency_evidence_v3"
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
    if (request.schemaName === "clarification_answer_suggestion_v3")
      return {
        suggestion: context,
        basis: "Source-backed",
        rationale:
          "The synthetic context explicitly states the sandbox problem, scope and success target.",
        referenceHandles: [
          JSON.parse(request.input).evidenceCatalogue[0].handle,
        ],
      };
    if (request.schemaName === "model_review")
      return {
        findings: [],
        summary: "Offline fixture validation only; no human approval.",
      };
    if (request.schemaName !== "prd_document_evidence_v5")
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
    fixtureVersion: SYNTHETIC_POLICY_VERSION,
    databaseMutation: false,
    fixture: project,
  });
  const underlying =
    options.provider ??
    (options.offline
      ? syntheticOfflineProvider(project)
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
          : request.schemaName === "clarification_answer_suggestion_v3"
            ? 1_500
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
    for (const question of project.clarificationQuestions.filter(
      (question) => question.status === "Open",
    ))
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response: syntheticQuestionAnswer(question),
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
      "SMOKE_FIXTURE_INVALID",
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
