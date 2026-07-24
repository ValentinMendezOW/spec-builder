import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import brdStandardTemplate from "@/config/templates/brd-standard-v1.json";
import {
  createDemoProject,
  createDemoStarterProject,
  DEMO_PROJECT,
} from "@/fixtures/demo-project";
import {
  CanonicalProjectSchema,
  RequirementSchema,
  type RequirementCategory,
} from "@/lib/schemas";
import {
  calculateQualityReport,
  findDuplicateRequirements,
  generateRequirementId,
  normalizeRequirementText,
  validateCanonicalInput,
  validateCanonicalProject,
  validateSourceReference,
} from "@/lib/validation";

describe("canonical schemas", () => {
  it("accepts the complete deterministic demo and returns independent copies", () => {
    expect(CanonicalProjectSchema.parse(DEMO_PROJECT).metadata.name).toBe(
      "Alta Digital PyME: Expediente Único",
    );
    const copy = createDemoProject();
    copy.metadata.name = "Changed";
    expect(DEMO_PROJECT.metadata.name).not.toBe("Changed");
  });

  it("rejects unknown fields and unstable requirement IDs", () => {
    expect(() =>
      CanonicalProjectSchema.parse({ ...DEMO_PROJECT, hiddenApproval: true }),
    ).toThrow();
    const requirement = DEMO_PROJECT.prd?.requirements[0];
    expect(requirement).toBeDefined();
    expect(() =>
      RequirementSchema.parse({
        ...requirement,
        requirementId: "requirement one",
      }),
    ).toThrow();
  });

  it("records real source and prompt SHA-256 provenance", () => {
    for (const source of DEMO_PROJECT.sources) {
      const expected = createHash("sha256")
        .update(source.chunks.map((chunk) => chunk.text).join(""))
        .digest("hex");
      expect(source.checksum).toBe(expected);
      expect(source.chunks.every((chunk) => chunk.checksum === expected)).toBe(
        true,
      );
    }
    for (const prompt of DEMO_PROJECT.promptVersions) {
      const expected = createHash("sha256")
        .update(readFileSync(prompt.path))
        .digest("hex");
      expect(prompt.checksum).toBe(expected);
    }
  });

  it("keeps the demo data and BRD prompts client-neutral", () => {
    const retiredClientLabel = String.fromCharCode(66, 66, 86, 65);
    expect(JSON.stringify(DEMO_PROJECT).toLowerCase()).not.toContain(
      retiredClientLabel.toLowerCase(),
    );
    for (const promptPath of [
      "prompts/brd-authoring-v3.md",
      "prompts/brd-independent-review-v3.md",
      "prompts/retired-client-prompt-removed.md",
    ]) {
      expect(readFileSync(promptPath, "utf8").toLowerCase()).not.toContain(
        retiredClientLabel.toLowerCase(),
      );
    }
  });

  it("seeds the specific source pack at the ingestion boundary", () => {
    const starter = createDemoStarterProject();
    expect(starter.metadata.businessOwner).toContain("Francisco Mendoza");
    expect(starter.sources.map((source) => source.filename)).toEqual([
      "alta-digital-pyme-product-brief.docx",
      "alta-digital-pyme-architecture-controls-memo.docx",
      "alta-digital-pyme-pilot-operations-plan.docx",
    ]);
    expect(starter.workflowRuns.at(-1)?.state).toBe("SOURCES_INGESTED");
    expect(starter.prd).toBeNull();
    expect(starter.jiraWorkItems).toEqual([]);
  });
});

describe("deterministic validation", () => {
  it("generates stable category IDs and rejects invalid sequences", () => {
    const expectations: Array<[RequirementCategory, string]> = [
      ["Functional", "REQ-FUN-001"],
      ["Non-functional", "REQ-NFR-001"],
      ["Data", "REQ-DAT-001"],
      ["Integration", "REQ-INT-001"],
      ["Security", "REQ-SEC-001"],
      ["Privacy", "REQ-PRV-001"],
      ["Regulatory or control", "REQ-CTL-001"],
      ["Operational", "REQ-OPS-001"],
      ["Observability", "REQ-OBS-001"],
      ["Accessibility", "REQ-ACC-001"],
    ];
    for (const [category, expected] of expectations)
      expect(generateRequirementId(category, 1)).toBe(expected);
    expect(() => generateRequirementId("Functional", 0)).toThrow(RangeError);
    expect(() => generateRequirementId("Functional", 1.5)).toThrow(RangeError);
  });

  it("normalizes and detects exact duplicate statements", () => {
    const project = createDemoProject();
    const first = project.prd?.requirements[0];
    const second = project.prd?.requirements[1];
    if (!first || !second) throw new Error("Fixture requirements missing");
    second.requirementStatement = `  ${first.requirementStatement.toUpperCase()}!!! `;
    expect(normalizeRequirementText("  Café\u2014CONSENT! ")).toBe(
      "cafe consent",
    );
    expect(findDuplicateRequirements([first, second])).toEqual([
      [first.requirementId, second.requirementId],
    ]);
    expect(
      validateCanonicalProject(project).some(
        (finding) => finding.category === "Duplicate requirement",
      ),
    ).toBe(true);
  });

  it("rejects fabricated citations and unsupported unmarked requirements", () => {
    const project = createDemoProject();
    const requirement = project.prd?.requirements[0];
    if (!requirement) throw new Error("Fixture requirement missing");
    const validReference = requirement.sourceReferences[0];
    if (!validReference) throw new Error("Fixture reference missing");
    expect(validateSourceReference(project, validReference)).toEqual([]);
    requirement.sourceReferences[0] = {
      ...validReference,
      chunkId: "fabricated-chunk",
    };
    let findings = validateCanonicalProject(project);
    expect(
      findings.some(
        (finding) =>
          finding.severity === "Critical" &&
          finding.category === "Source reference",
      ),
    ).toBe(true);

    requirement.sourceReferences = [];
    requirement.inference = false;
    findings = validateCanonicalProject(project);
    expect(
      findings.some((finding) =>
        finding.findingId.startsWith("unsupported-unmarked"),
      ),
    ).toBe(true);
  });

  it("returns a structured schema finding at a runtime trust boundary", () => {
    const result = validateCanonicalInput({ schemaVersion: "wrong" });
    expect(result.valid).toBe(false);
    expect(result.findings[0]?.severity).toBe("Critical");
    expect(result.findings[0]?.findingId).toBe("schema-invalid");
  });

  it("surfaces hidden gaps, approval conflicts, invalid workflow history, and broken Jira links", () => {
    const project = createDemoProject();
    if (!project.prd) throw new Error("Fixture PRD missing");
    project.prd.sections = project.prd.sections.filter(
      (section) => section.title !== "Executive summary",
    );
    const emptySection = project.prd.sections.find(
      (section) => section.status === "Complete",
    );
    if (emptySection) emptySection.content = "";
    const requirement = project.prd.requirements.find(
      (candidate) => candidate.category === "Functional",
    );
    if (!requirement) throw new Error("Fixture functional requirement missing");
    requirement.acceptanceCriteria = [];
    requirement.status = "Unresolved";
    requirement.humanApprovalStatus = "Approved";
    requirement.rationale = "TBD placeholder";
    project.jiraWorkItems[0]!.summary = "";
    project.jiraWorkItems[1]!.parentExternalId = "MISSING-EPIC";
    project.workflowRuns[0]!.transitions[0]!.newState = "APPROVED";
    project.approvals.push({
      approvalId: "unsafe-approval",
      projectId: project.metadata.projectId,
      artifactType: "PRD",
      artifactId: project.prd.documentId,
      status: "Approved",
      actorType: "Model",
      actorId: "model",
      actorDisplayName: "Model",
      persona: "Product Owner",
      rationale: "Unsafe",
      approvedAt: "2026-01-15T16:00:00.000Z",
    } as never);

    const categories = validateCanonicalProject(project).map(
      (finding) => finding.category,
    );
    expect(categories).toEqual(
      expect.arrayContaining([
        "Required section",
        "Hidden gap",
        "Acceptance criteria",
        "Approval integrity",
        "Jira structure",
        "Workflow integrity",
      ]),
    );
  });

  it("enforces every configured required section as a blocking check", () => {
    const project = createDemoProject();
    if (!project.prd) throw new Error("Fixture PRD missing");
    project.prd.sections = project.prd.sections.filter(
      (section) => section.sectionId !== "risks-and-mitigations",
    );
    const empty = project.prd.sections.find(
      (section) => section.sectionId === "assumptions-open-questions-decisions",
    );
    if (!empty) throw new Error("Configured fixture section missing");
    empty.status = "Empty";

    const findings = validateCanonicalProject(project);
    for (const findingId of [
      "section-missing-risks-and-mitigations",
      "section-empty-assumptions-open-questions-decisions",
    ]) {
      expect(findings).toContainEqual(
        expect.objectContaining({
          findingId,
          severity: "Critical",
          category: "Required section",
        }),
      );
    }
  });

  it("validates required BRD sections by configured ID or equivalent title", () => {
    const project = createDemoProject();
    if (!project.prd) throw new Error("Fixture PRD missing");
    const baseSection = project.prd.sections[0];
    if (!baseSection) throw new Error("Fixture section missing");
    project.metadata.prdTemplateId = brdStandardTemplate.templateId;
    project.prd.templateId = brdStandardTemplate.templateId;
    project.prd.sections = brdStandardTemplate.sections.map(
      (configuredSection) => ({
        ...structuredClone(baseSection),
        sectionId: configuredSection.id,
        title: configuredSection.title,
        order: configuredSection.order,
        requirementLevel:
          configuredSection.requirementLevel === "required"
            ? ("Required" as const)
            : configuredSection.requirementLevel === "recommended"
              ? ("Recommended" as const)
              : ("Optional" as const),
        status: "Complete" as const,
        content: `Reviewed content for ${configuredSection.title}.`,
      }),
    );
    const documentControl = project.prd.sections.find(
      (section) => section.sectionId === "document-control-and-version",
    );
    if (!documentControl) throw new Error("BRD section fixture missing");
    documentControl.sectionId = "model-document-control";
    documentControl.title = "Version History & Document Control";

    expect(
      validateCanonicalProject(project).filter(
        (finding) => finding.category === "Required section",
      ),
    ).toEqual([]);

    project.prd.sections = project.prd.sections.filter(
      (section) => section.sectionId !== "business-rules",
    );
    expect(validateCanonicalProject(project)).toContainEqual(
      expect.objectContaining({
        findingId: "section-missing-business-rules",
        severity: "Critical",
        category: "Required section",
      }),
    );
  });

  it("blocks mandatory requirements without reviewable acceptance criteria", () => {
    const project = createDemoProject();
    const requirement = project.prd?.requirements.find(
      (candidate) => candidate.requirementId === "REQ-SEC-001",
    );
    if (!requirement) throw new Error("Fixture requirement missing");
    requirement.acceptanceCriteria = [];

    expect(validateCanonicalProject(project)).toContainEqual(
      expect.objectContaining({
        findingId: "mandatory-acceptance-req-sec-001",
        severity: "Critical",
        category: "Non-negotiable requirement",
      }),
    );

    requirement.acceptanceCriteria = [
      {
        criterionId: "AC-SEC-001-PLACEHOLDER",
        statement: "TBD placeholder",
        given: null,
        when: null,
        then: null,
        reviewStatus: "Draft",
      },
    ];
    expect(validateCanonicalProject(project)).toContainEqual(
      expect.objectContaining({
        findingId: "mandatory-acceptance-req-sec-001",
        severity: "Critical",
      }),
    );
  });

  it("handles missing PRDs and detailed source-reference mismatches", () => {
    const project = createDemoProject();
    const reference = project.prd?.requirements[0]?.sourceReferences[0];
    if (!reference) throw new Error("Fixture source reference missing");
    expect(
      validateSourceReference(project, {
        ...reference,
        documentId: "unknown-document",
      }),
    ).toEqual(["Unknown source document unknown-document."]);
    expect(
      validateSourceReference(project, {
        ...reference,
        chunkId: "unknown-chunk",
      }),
    ).toEqual([
      `Unknown source chunk unknown-chunk in ${reference.documentId}.`,
    ]);
    const source = project.sources.find(
      (candidate) => candidate.documentId === reference.documentId,
    );
    if (!source) throw new Error("Fixture source missing");
    source.included = false;
    const issues = validateSourceReference(project, {
      ...reference,
      pageNumber: 9,
      sourceAuthority: "Unverified",
      shortEvidenceSnippet: "fabricated evidence",
    });
    expect(issues.join(" ")).toMatch(/excluded.*Page.*Authority.*not present/i);

    project.prd = null;
    expect(validateCanonicalProject(project)[0]?.findingId).toBe("prd-missing");
  });

  it("calculates transparent component metrics", () => {
    const project = createDemoProject();
    const report = calculateQualityReport(project);
    expect(report.metrics.map((metric) => metric.metricId)).toContain(
      "requirement-traceability",
    );
    expect(report.compositePercent).toBeGreaterThan(0);
    expect(report.compositePercent).toBeLessThanOrEqual(100);

    for (const requirement of project.prd?.requirements ?? []) {
      requirement.humanApprovalStatus = "Approved";
    }
    expect(calculateQualityReport(project).compositePercent).toBe(
      report.compositePercent,
    );

    project.prd = null;
    const empty = calculateQualityReport(project);
    expect(empty.compositePercent).toBe(0);
    expect(empty.approvalAllowed).toBe(false);
  });

  it("counts concrete passive-voice acceptance criteria as testable", () => {
    const project = createDemoProject();
    const requirement = project.prd?.requirements[0];
    const criterion = requirement?.acceptanceCriteria[0];
    if (!project.prd || !requirement || !criterion) {
      throw new Error("Quality metric fixture is incomplete.");
    }
    for (const item of project.prd.requirements) {
      item.acceptanceCriteria = [];
    }
    requirement.acceptanceCriteria = [
      {
        ...criterion,
        statement:
          "The same dossier identifier is returned for a resumed authenticated application.",
        given: "Given an authenticated applicant resumes an application",
        when: "When the existing dossier is retrieved",
        then: null,
      },
    ];

    const metric = calculateQualityReport(project).metrics.find(
      (item) => item.metricId === "requirement-testability",
    );
    expect(metric?.numerator).toBe(1);
  });
});
