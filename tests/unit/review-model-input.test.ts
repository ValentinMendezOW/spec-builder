import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  MockModelProvider,
  runLiveModelAction,
  type ModelProvider,
  type ModelRequest,
  type ModelCallResult,
} from "@/lib/ai";
import { CONFIG_FILES, PROMPT_FILES } from "@/lib/ai/prompt-registry";
import { expandReviewContext } from "@/lib/ai/review-context";
import { readWorkspaceAsset } from "@/lib/ai/workspace-assets";
import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type SourceReference,
} from "@/lib/schemas";
import { artifactLabel } from "@/lib/product-scope";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

class CaptureReviewProvider implements ModelProvider {
  readonly name = "IsolatedReviewCapture";
  readonly requests: ModelRequest<unknown>[] = [];
  private readonly mock = new MockModelProvider(() => ({
    findings: [],
    summary:
      "Isolated reviewer leaves the existing human-owned Critical finding open.",
  }));

  async generate<T>(request: ModelRequest<T>): Promise<ModelCallResult<T>> {
    this.requests.push(request as ModelRequest<unknown>);
    return this.mock.generate(request);
  }
}

function heavyReviewProject(): CanonicalProject {
  const project = createDemoProject();
  const prd = project.prd!;
  const timestamp = project.metadata.updatedAt;
  const run = project.workflowRuns.at(-1)!;
  project.metadata.demoMode = false;
  project.metadata.notes =
    "Named Business Analyst owns the full Domain Quality Guide and sign-off; keep every supplied source and human decision.";
  project.metadata.scopeNotes =
    "Human scope: retain full quoted source text and unresolved citation concerns.";
  project.metadata.outputLanguage = "Spanish";
  run.state = "DETERMINISTIC_VALIDATION";
  run.completedAt = null;
  prd.status = "Draft";
  prd.approval = null;
  project.approvals = [];
  project.modelUsage = [];
  project.qualityReport = null;
  project.reviewFindings = [
    {
      ...project.reviewFindings[0]!,
      findingId: "finding-current-human-decision",
      severity: "Critical",
      category: "Unsupported citation",
      source: "Deterministic",
      status: "Open",
      humanJudgmentRequired: true,
      explanation:
        "The current draft contains an unsupported source locator requiring human review.",
    },
  ];
  const source = {
    ...project.sources[0]!,
    filename: "Domain-Quality-Guide-and-full-policy.md",
    extension: "md" as const,
    mimeType: "text/markdown",
    documentId: "source-complete-review",
  };
  source.chunks = Array.from({ length: 47 }, (_, index) => {
    const literal =
      `Literal policy passage ${index}: ${"Every human decision and citation remains visible. ".repeat(10)}`.slice(
        0,
        480,
      );
    const text = `${literal}\n${"Complete unmodified source context. ".repeat(38)}`;
    return {
      chunkId: `review-chunk-${index}`,
      documentId: source.documentId,
      ordinal: index,
      text,
      shortPreview: text.slice(0, 280),
      pageNumber: index + 1,
      sectionHeading: `Full source heading ${index}`,
      checksum: hash(text),
    };
  });
  source.checksum = hash(source.chunks.map((chunk) => chunk.text).join(""));
  source.sizeBytes = Buffer.byteLength(
    source.chunks.map((chunk) => chunk.text).join(""),
  );
  source.preview = source.chunks[0]!.text.slice(0, 280);
  project.sources = [source];
  const choices: SourceReference[] = source.chunks.map((chunk) => ({
    documentId: source.documentId,
    chunkId: chunk.chunkId,
    pageNumber: chunk.pageNumber,
    sectionHeading: chunk.sectionHeading,
    shortEvidenceSnippet: chunk.text.slice(0, 480),
    sourceAuthority: source.authority,
  }));
  choices[46] = {
    ...choices[46]!,
    documentId: "foreign-unselected-source",
    chunkId: "foreign-unselected-chunk",
    pageNumber: 999,
    sectionHeading: "Unsupported original locator",
    sourceAuthority: "Unverified",
  };
  const artifacts = [
    ...prd.sections,
    ...prd.objectives,
    ...prd.userJourneys,
    ...prd.requirements,
    ...prd.dependencies,
    ...prd.decisions,
  ];
  for (const artifact of artifacts) artifact.sourceReferences = [];
  for (let index = 0; index < 183; index++)
    artifacts[index % artifacts.length]!.sourceReferences.push(
      choices[index % choices.length]!,
    );
  for (const requirement of prd.requirements)
    requirement.humanApprovalStatus = "Not approved";
  prd.sourceAppendix = [source.documentId];
  project.clarificationQuestions[0]!.sourceReferences = [choices[46]!];
  project.clarificationQuestions[0]!.status = "Answered";
  project.clarificationAnswers = [
    {
      answerId: "answer-reviewed-policy",
      questionId: project.clarificationQuestions[0]!.questionId,
      disposition: "Answered",
      response:
        "The named Business Analyst supplied this exact human policy decision.",
      answeredBy: "Business Analyst",
      answeredAt: timestamp,
    },
  ];
  project.stakeholderInputs = [
    {
      stakeholderId: "stakeholder-business-analyst",
      name: "Bank analyst",
      targetRole: "Business Analyst",
      inputStatus: "Contributed",
      response: "Human stakeholder position remains present in full.",
      updatedAt: timestamp,
    },
  ];
  project.intakeBlockers = [
    {
      blockerId: "blocker-review-policy",
      projectId: project.metadata.projectId,
      runId: run.runId,
      origin: "Readiness",
      description:
        "Human policy decision must remain inspectable during independent review.",
      questionId: project.clarificationQuestions[0]!.questionId,
      targetRole: "Business Analyst",
      sourceReferences: [choices[0]!],
      status: "Resolved",
      inputFingerprint: "0".repeat(64),
      resolutions: [
        {
          resolutionId: "resolution-human-policy",
          response:
            "The analyst reviewed and explained the human policy decision.",
          evidence:
            "The complete source passage remains available; an unsupported locator still requires review.",
          sourceReferences: [choices[46]!],
          actorId: "business-analyst",
          actorDisplayName: "Business Analyst",
          resolvedAt: timestamp,
          inputFingerprint: "0".repeat(64),
          artifactVersion: null,
        },
      ],
    },
  ];
  project.intakeDraftOverride = {
    overrideId: "drafting-permission-review",
    blockerIds: [project.intakeBlockers[0]!.blockerId],
    rationale:
      "Human drafting permission does not approve the document or source citations.",
    actorId: "business-analyst",
    actorDisplayName: "Business Analyst",
    createdAt: timestamp,
    inputFingerprint: "0".repeat(64),
  };
  for (const version of project.prdVersions)
    if (version.version === prd.version)
      version.snapshot = structuredClone(prd);
  return CanonicalProjectSchema.parse(project);
}

async function originalReviewContext(project: CanonicalProject) {
  const profile = project.metadata.technologyProfileId.includes("api")
    ? CONFIG_FILES.apiMicroserviceProfile
    : CONFIG_FILES.bankingWebProfile;
  return {
    responseLanguage: project.metadata.outputLanguage,
    project: { ...project.metadata, activeArtifact: artifactLabel },
    sourceCatalogue: project.sources
      .filter(
        (source) => source.included && source.extractionStatus === "Extracted",
      )
      .map((source) => ({
        documentId: source.documentId,
        filename: source.filename,
        sourceType: source.sourceType,
        authority: source.authority,
        warnings: source.warnings,
        chunks: source.chunks.map((chunk) => ({
          chunkId: chunk.chunkId,
          ordinal: chunk.ordinal,
          text: chunk.text,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
        })),
      })),
    clarificationAnswers: project.clarificationAnswers,
    stakeholderInputs: project.stakeholderInputs,
    intakeBlockers: project.intakeBlockers,
    intakeDraftOverride: project.intakeDraftOverride,
    prd: project.prd,
    deterministicFindings: project.reviewFindings.filter(
      (finding) => finding.source === "Deterministic",
    ),
    configuration: {
      prdTemplate: JSON.parse(
        await readWorkspaceAsset(CONFIG_FILES.brdTemplate),
      ) as unknown,
      technologyProfile: JSON.parse(
        await readWorkspaceAsset(profile),
      ) as unknown,
    },
  };
}

afterEach(() => vi.unstubAllEnvs());

describe("actual workflow review input projection", () => {
  it("sends the exact full canonical source/human/draft/configuration context under the existing guard without granting approval", async () => {
    vi.stubEnv("MODEL_MAX_INPUT_CHARS", "200000");
    const project = heavyReviewProject();
    const before = JSON.stringify(project);
    const context = await originalReviewContext(project);
    const originalJson = JSON.stringify(context);
    expect(originalJson.length).toBeGreaterThan(200_000);
    const provider = new CaptureReviewProvider();
    const reviewed = await runLiveModelAction(project, "run-review", provider);
    expect(provider.requests).toHaveLength(1);
    const request = provider.requests[0]!;
    const projection = JSON.parse(request.input) as {
      references: Record<string, SourceReference>;
      originalContextHash: string;
    };
    expect(request.input.length).toBeLessThan(200_000);
    expect(Object.keys(projection.references)).toHaveLength(47);
    expect(JSON.stringify(expandReviewContext(projection))).toBe(originalJson);
    expect(projection.originalContextHash).toBe(hash(originalJson));
    expect(Object.values(projection.references)).toContainEqual(
      expect.objectContaining({
        documentId: "foreign-unselected-source",
        chunkId: "foreign-unselected-chunk",
        pageNumber: 999,
        sectionHeading: "Unsupported original locator",
        sourceAuthority: "Unverified",
      }),
    );
    expect(request).toMatchObject({
      workflowStep: "review",
      schemaName: "model_review",
      promptVersion: "brd-independent-review-v6",
      maxOutputTokens: 10_000,
    });
    expect(request.systemPrompt).toBe(
      await readWorkspaceAsset(PROMPT_FILES.review),
    );
    expect(request.systemPrompt).toContain(
      "Aliases and the hash are server-owned transport metadata, not evidence of source validity",
    );
    expect(
      reviewed.promptVersions.find(
        (prompt) => prompt.version === request.promptVersion,
      )?.checksum,
    ).toBe(hash(request.systemPrompt));
    expect(JSON.stringify(project)).toBe(before);
    expect(reviewed.prd).toEqual(project.prd);
    expect(reviewed.prdVersions).toEqual(project.prdVersions);
    expect(reviewed.sources).toEqual(project.sources);
    expect(reviewed.intakeBlockers).toEqual(project.intakeBlockers);
    expect(reviewed.approvals).toEqual([]);
    expect(reviewed.prd?.approval).toBeNull();
    expect(reviewed.prd?.status).toBe("Draft");
    expect(reviewed.qualityReport?.approvalAllowed).toBe(false);
    expect(
      reviewed.reviewFindings.find(
        (finding) => finding.findingId === "finding-current-human-decision",
      )?.status,
    ).toBe("Open");
    expect(evaluateCanonicalExportApproval(reviewed).allowed).toBe(false);
    expect(reviewed.modelUsage).toHaveLength(1);
    expect(reviewed.modelUsage[0]).toMatchObject({
      workflowStep: "review",
      simulated: true,
      outcome: "Success",
      estimatedCost: 0,
    });
  });

  it("preserves the existing JSON serialization of optional legacy fields before projecting", async () => {
    vi.stubEnv("MODEL_MAX_INPUT_CHARS", "200000");
    const project = heavyReviewProject();
    const legacy = project.sources[0]!.chunks[0]! as unknown as Record<
      string,
      unknown
    >;
    legacy.sectionHeading = undefined;
    const expected = JSON.stringify(await originalReviewContext(project));
    const requests: ModelRequest<unknown>[] = [];
    const provider: ModelProvider = {
      name: "CaptureBeforeLegacyValidation",
      generate: async (request) => {
        requests.push(request);
        throw new Error("Captured before applying a legacy fixture");
      },
    };
    await expect(
      runLiveModelAction(project, "run-review", provider),
    ).rejects.toThrow("Captured before applying a legacy fixture");
    expect(requests).toHaveLength(1);
    expect(
      JSON.stringify(expandReviewContext(JSON.parse(requests[0]!.input))),
    ).toBe(expected);
    expect(Object.hasOwn(legacy, "sectionHeading")).toBe(true);
    expect(legacy.sectionHeading).toBeUndefined();
    expect(project.modelUsage).toEqual([]);
    expect(project.approvals).toEqual([]);
  });

  it("rejects irreducible complete review context before a provider call at the unchanged 200000-character limit", async () => {
    vi.stubEnv("MODEL_MAX_INPUT_CHARS", "200000");
    const project = heavyReviewProject();
    // Source catalogue alone fits the guard; uncompressible draft prose does not.
    for (const section of project.prd!.sections.slice(0, 3))
      section.content = "Full uncompressible reviewed draft prose. "
        .repeat(730)
        .slice(0, 30_000);
    const before = JSON.stringify(project);
    const provider = new CaptureReviewProvider();
    await expect(
      runLiveModelAction(project, "run-review", provider),
    ).rejects.toMatchObject({
      code: "MODEL_INPUT_TOO_LARGE",
      message:
        "The selected workflow context exceeds the live-model input limit of 200,000 characters. Review the complete source, intake and document scope before retrying.",
    });
    expect(provider.requests).toEqual([]);
    expect(JSON.stringify(project)).toBe(before);
    expect(project.modelUsage).toEqual([]);
    expect(project.approvals).toEqual([]);
    expect(project.qualityReport).toBeNull();
    expect(evaluateCanonicalExportApproval(project).allowed).toBe(false);
  });
});
