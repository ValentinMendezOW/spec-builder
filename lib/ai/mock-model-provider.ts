import { createHash } from "node:crypto";
import { createDemoProject } from "@/fixtures/demo-project";
import type { ModelUsage } from "@/lib/schemas";
import { PRDDocumentSchema, ReadinessAnalysisSchema } from "@/lib/schemas";
import { intakeConsistencyFixtureWire } from "@/lib/ai/intake-consistency-evidence";
import {
  authoredFixtureWire,
  type AuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";
import {
  failedUsage,
  normalizeGeneratedPunctuation,
  type ModelCallResult,
  type ModelProvider,
  type ModelRequest,
} from "./provider";

export type MockResponseResolver = (
  request: ModelRequest<unknown>,
) => unknown | Promise<unknown>;

function defaultResponse(request: ModelRequest<unknown>): unknown {
  const project = createDemoProject();
  switch (request.workflowStep) {
    case "readiness":
      return project.readiness
        ? {
            ...project.readiness,
            projectId: request.projectId,
            clarificationQuestions:
              project.readiness.clarificationQuestions.map((question) => ({
                ...question,
                projectId: request.projectId,
              })),
          }
        : null;
    case "authoring":
      if (!project.prd) return null;
      const { changeLog: _authoringChangeLog, ...authoredPrd } = project.prd;
      void _authoringChangeLog;
      return { ...authoredPrd, projectId: request.projectId };
    case "review":
      return {
        findings: project.reviewFindings.filter(
          (finding) => finding.source === "Model review",
        ),
        summary:
          "The deterministic review found a retention contradiction, missing performance target, and weak acceptance criterion.",
      };
    case "revision":
      if (!project.prd) return null;
      const { changeLog, ...revisedPrd } = project.prd;
      return {
        revisedPrd: { ...revisedPrd, projectId: request.projectId },
        changes: changeLog.map((change) => ({
          ...change,
          requirementIdMapping: Object.entries(change.requirementIdMapping).map(
            ([fromRequirementId, toRequirementIds]) => ({
              fromRequirementId,
              toRequirementIds,
            }),
          ),
        })),
        unresolvedFindingIds: project.reviewFindings
          .filter((finding) => finding.humanJudgmentRequired)
          .map((finding) => finding.findingId),
      };
    case "jira":
      return { workItems: project.jiraWorkItems };
  }
}

export class MockModelProvider implements ModelProvider {
  readonly name = "MockModelProvider";
  readonly model = "mock-specbuilder-v1";
  #sequence = 0;

  constructor(
    private readonly resolver: MockResponseResolver = defaultResponse,
  ) {}

  async generate<T>(request: ModelRequest<T>): Promise<ModelCallResult<T>> {
    this.#sequence += 1;
    const callId = `mock-${request.workflowStep}-${String(this.#sequence).padStart(3, "0")}`;
    const startedAt = "2026-01-15T15:00:00.000Z";
    try {
      let raw = await this.resolver(request as ModelRequest<unknown>);
      // Existing canonical demo fixtures simulate choosing known evidence IDs.
      // The live provider never performs this fixture-only conversion.
      if (
        ["prd_document_evidence_v5", "targeted_revision_evidence_v3"].includes(
          request.schemaName,
        )
      ) {
        const { evidenceCatalogue } = JSON.parse(request.input) as {
          evidenceCatalogue: AuthoredEvidenceCatalogue;
        };
        const value = raw as Record<string, unknown>;
        const canonicalFixture = (document: Record<string, unknown>) =>
          !Object.prototype.hasOwnProperty.call(document, "evidenceBindings") &&
          Array.isArray(document.sections) &&
          document.sections.some(
            (section) =>
              section &&
              typeof section === "object" &&
              "sourceReferences" in section,
          ) &&
          ![
            "sections",
            "objectives",
            "userJourneys",
            "requirements",
            "dependencies",
            "decisions",
          ].some(
            (kind) =>
              Array.isArray(document[kind]) &&
              document[kind].some(
                (artifact: unknown) =>
                  artifact &&
                  typeof artifact === "object" &&
                  "referenceHandles" in artifact,
              ),
          );
        if (request.workflowStep === "authoring" && canonicalFixture(value)) {
          raw = authoredFixtureWire(
            PRDDocumentSchema.parse({ ...value, changeLog: [] }),
            evidenceCatalogue,
          );
        } else if (request.workflowStep === "revision") {
          const revised = value.revisedPrd as Record<string, unknown>;
          if (canonicalFixture(revised))
            raw = {
              ...value,
              revisedPrd: authoredFixtureWire(
                PRDDocumentSchema.parse({ ...revised, changeLog: [] }),
                evidenceCatalogue,
              ),
            };
        }
      }
      if (request.schemaName === "intake_consistency_evidence_v3") {
        const { evidenceCatalogue } = JSON.parse(request.input) as {
          evidenceCatalogue: AuthoredEvidenceCatalogue;
        };
        const value = raw as Record<string, unknown>;
        if (!("assessments" in value))
          raw = intakeConsistencyFixtureWire(
            ReadinessAnalysisSchema.parse(raw),
            evidenceCatalogue,
          );
      }
      const parsed = request.schema.safeParse(
        normalizeGeneratedPunctuation(raw),
      );
      if (!parsed.success) {
        return {
          ok: false,
          error: {
            code: "MALFORMED_OUTPUT",
            message:
              "The deterministic mock response did not satisfy the requested structured-output schema.",
            retryable: false,
          },
          usage: failedUsage(
            request,
            this.model,
            callId,
            startedAt,
            0,
            0,
            true,
          ),
        };
      }

      const inputTokens = Math.ceil(request.input.length / 4);
      const outputTokens = Math.ceil(JSON.stringify(parsed.data).length / 4);
      const usage: ModelUsage = {
        usageId: `usage-${callId}`,
        callId,
        projectId: request.projectId,
        runId: request.runId,
        workflowStep: request.workflowStep,
        model: this.model,
        promptVersion: request.promptVersion,
        startedAt,
        latencyMs:
          80 +
          (parseInt(
            createHash("sha256")
              .update(request.input)
              .digest("hex")
              .slice(0, 2),
            16,
          ) %
            120),
        inputTokens,
        cachedInputTokens: 0,
        outputTokens,
        reasoningTokens: 0,
        totalTokens: inputTokens + outputTokens,
        retryCount: 0,
        outcome: "Success",
        simulated: true,
        estimatedCost: 0,
        currency: "USD",
      };
      return { ok: true, data: parsed.data, responseId: callId, usage };
    } catch {
      return {
        ok: false,
        error: {
          code: "PROVIDER_ERROR",
          message:
            "The deterministic mock provider failed without exposing source content.",
          retryable: false,
        },
        usage: failedUsage(request, this.model, callId, startedAt, 0, 0, true),
      };
    }
  }
}
