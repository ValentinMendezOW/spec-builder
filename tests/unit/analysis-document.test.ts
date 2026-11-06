import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import mammoth from "mammoth";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import type PdfParse from "pdf-parse";
import { PDFDocument } from "pdf-lib";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import {
  analysisDocumentText,
  composeAnalysisDocument,
} from "@/lib/exports/analysis-document";
import { analysisToDocx } from "@/lib/exports/analysis-docx";
import { analysisToPdf } from "@/lib/exports/analysis-pdf";
import { generateCanonicalExports } from "@/lib/exports/export-bundle";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import type { CanonicalProject } from "@/lib/schemas";
import { createPreparedBrdExample } from "@/lib/workflow/prepared-brd-example";

function approved(): CanonicalProject {
  let project = createDemoProject();
  for (const action of [
    "analyze-readiness",
    "answer-clarification",
    "generate-prd",
    "run-validation",
    "run-review",
    "revise-prd",
    "approve-prd",
  ] as const) {
    project = runDemoAction(project, action);
  }
  return project;
}

function flatten(text: string): string {
  return text.replace(/\s/g, "");
}

function approvedInLanguage(language: "English" | "Spanish") {
  let project = createDemoStarterProject();
  project.metadata.outputLanguage = language;
  project = runDemoAction(project, "analyze-readiness");
  for (const question of project.clarificationQuestions) {
    if (question.status === "Open")
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response:
          language === "Spanish"
            ? "El responsable humano confirma la decisión documentada para el piloto."
            : "The human owner confirms the documented decision for the pilot.",
      });
  }
  for (const action of [
    "generate-prd",
    "run-validation",
    "run-review",
    "revise-prd",
    "approve-prd",
  ] as const)
    project = runDemoAction(project, action);
  return project;
}

async function pdfBody(buffer: Uint8Array) {
  // Use the package's public options contract with its non-executing entry point.
  const parse = pdfParse as typeof PdfParse;
  const result = await parse(Buffer.from(buffer), {
    pagerender: async (page: {
      getTextContent: () => Promise<{
        items: Array<{ str: string; transform: number[] }>;
      }>;
    }) => {
      const content = await page.getTextContent();
      // Ignore only the separate page footer, not body evidence.
      return content.items
        .filter((item) => (item.transform[5] ?? 0) > 50)
        .map((item) => item.str)
        .join("\n");
    },
  });
  return result.text;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("canonical functional analysis document", () => {
  it.each(["en", "es"] as const)(
    "structures the %s prepared analysis as document control and evidence-backed use case records",
    (language) => {
      const project = createPreparedBrdExample(language);
      const before = structuredClone(project);
      const document = composeAnalysisDocument(project);
      const records = document.blocks.filter(
        (block) => block.kind === "record",
      );
      expect(records).toHaveLength(4);
      expect(
        records[0]!.rows?.find(
          (row) => row.value === project.metadata.projectId,
        ),
      ).toBeDefined();
      for (const journey of project.prd!.userJourneys)
        expect(
          records.some(
            (record) =>
              record.text.includes(journey.journeyId) &&
              record.text.includes(journey.outcome),
          ),
        ).toBe(true);
      const text = analysisDocumentText(document);
      expect(text).toContain(
        language === "es" ? "Ejemplo de demo" : "Demo example",
      );
      expect(text).toContain(
        language === "es" ? "1. Control del documento" : "1. Document control",
      );
      for (const sectionId of [
        "executive-summary",
        "service-requirements",
        "data-requirements",
        "security-privacy-regulatory-controls",
      ])
        expect(text).toContain(
          project.prd!.sections.find(
            (section) => section.sectionId === sectionId,
          )!.content,
        );
      expect(project).toEqual(before);
    },
  );

  it("keeps a section heading with its subheading and first body lines at a page boundary", async () => {
    const document = composeAnalysisDocument(createDemoProject());
    document.blocks = [
      ...Array.from({ length: 28 }, (_, index) => ({
        kind: "paragraph" as const,
        text: `Filler ${index}`,
      })),
      { kind: "heading", text: "Scope and exclusions" },
      { kind: "subheading", text: "Recorded scope" },
      { kind: "paragraph", text: "First body line" },
      { kind: "paragraph", text: "Second body line" },
      { kind: "paragraph", text: "Third body line" },
    ];
    // The bundled old PDF.js parser rejects this valid compact PDF when first
    // initialized inside Vitest's transformed runtime. Parse the original bytes
    // in Node, retaining the same per-page assertions (no PDF normalization).
    const pages: string[][] = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "-e",
          `
      const parse = require('pdf-parse/lib/pdf-parse.js');
      const input = require('node:fs').readFileSync(0);
      const pages = [];
      parse(input, { pagerender: async page => {
        const text = (await page.getTextContent()).items
          .filter(item => (item.transform[5] ?? 0) > 50).map(item => item.str);
        pages.push(text);
        return text.join('\\n');
      }}).then(() => process.stdout.write(JSON.stringify(pages)))
        .catch(error => { process.stderr.write(String(error)); process.exit(1); });
    `,
        ],
        { input: Buffer.from(await analysisToPdf(document)), encoding: "utf8" },
      ),
    );
    const scopePage = pages.find((page) =>
      page.includes("Scope and exclusions"),
    );
    expect(scopePage).toEqual(
      expect.arrayContaining([
        "Recorded scope",
        "First body line",
        "Second body line",
        "Third body line",
      ]),
    );
  });

  it("retains recorded narrative actors, journeys, objectives, dependencies and risks without inferring structured records", () => {
    const project = createDemoProject();
    const sectionIds = [
      "business-actors",
      "personas-or-user-groups",
      "stakeholders-and-signoff",
      "stakeholders-and-responsibilities",
      "business-process-journeys",
      "user-journeys",
      "dependencies-and-constraints",
      "dependencies",
      "constraints",
      "risks-and-mitigations",
      "systems-and-integrations",
      "integration-requirements",
      "open-questions",
      "decision-log",
      "objectives-and-success-measures",
      "objectives-and-measurable-outcomes",
    ];
    project.prd!.stakeholders = [];
    project.prd!.userJourneys = [];
    project.prd!.dependencies = [];
    project.prd!.risks = [];
    // A structured objective must not hide additional narrative outcomes.
    expect(project.prd!.objectives.length).toBeGreaterThan(0);
    project.prd!.sections = sectionIds.map((sectionId, order) => ({
      ...project.prd!.sections[0]!,
      sectionId,
      order,
      title: sectionId,
      content: `RECORDED-NARRATIVE-${sectionId}`,
      sourceReferences: [],
    }));
    const text = analysisDocumentText(composeAnalysisDocument(project));
    for (const sectionId of sectionIds)
      expect(text).toContain(`RECORDED-NARRATIVE-${sectionId}`);
    expect(text).toContain("No structured document actors are recorded.");
    expect(project.prd!.userJourneys).toEqual([]);
  });

  it.each(["English", "Spanish"] as const)(
    "uses the %s document language and gives DOCX/PDF the same full text",
    async (language) => {
      const project = approvedInLanguage(language);
      expect(project.prd!.language).toBe(language);
      project.metadata.outputLanguage =
        language === "Spanish" ? "English" : "Spanish";
      project.metadata.name = "Análisis / Muñoz & crédito <México>";
      const sourceText =
        project.prd!.requirements[0]!.sourceReferences[0]!.shortEvidenceSnippet;
      const copy = structuredClone(project);
      const document = composeAnalysisDocument(project);
      expect(document.title).toBe(
        language === "Spanish" ? "Documento de Análisis" : "Analysis Document",
      );
      expect(document.language).toBe(language);
      const [docx, pdf] = await Promise.all([
        analysisToDocx(document),
        analysisToPdf(document),
      ]);
      expect(Buffer.from(docx).subarray(0, 2).toString()).toBe("PK");
      expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
      const parsed = await PDFDocument.load(pdf);
      expect(parsed.getPageCount()).toBeGreaterThan(1);
      expect(parsed.getTitle()).toBe(document.title);
      const [word, pdfText] = await Promise.all([
        mammoth.extractRawText({ buffer: Buffer.from(docx) }),
        pdfBody(pdf),
      ]);
      expect(flatten(word.value)).toBe(flatten(analysisDocumentText(document)));
      expect(flatten(pdfText)).toBe(flatten(analysisDocumentText(document)));
      expect(word.value).toContain(sourceText);
      expect(word.value).toContain("Muñoz & crédito <México>");
      expect(project).toEqual(copy);
    },
  );

  it("labels absent information, assumptions and human input without constructing use cases", () => {
    const project = createDemoProject();
    project.prd!.userJourneys = [];
    project.prd!.objectives = [];
    project.prd!.dependencies = [];
    project.prd!.sections = [{ ...project.prd!.sections[0]!, content: "" }];
    project.prd!.requirements[0]!.inference = true;
    project.clarificationAnswers[0]!.response =
      "Keep the owner’s exact answer: 6 meses / año.";
    const doc = analysisDocumentText(composeAnalysisDocument(project));
    expect(doc).toContain("No structured functional use case is recorded.");
    expect(doc).toContain("Not recorded in the current cycle.");
    expect(doc).toContain("Inferred / requires confirmation");
    expect(doc).toContain("Keep the owner’s exact answer: 6 meses / año.");
    expect(doc).toContain("not a validated official bank template");
    expect(doc).not.toContain("Technical requirements annex");
  });

  it("never mixes archived intake, old decisions or source context into a new cycle", () => {
    const original = approved();
    original.metadata.notes = "ARCHIVED_ONLY_CONFIDENTIAL_NOTES";
    const next = startNewVersion(original, {
      reason: "Begin a new requirements cycle",
    });
    next.prd = createDemoProject().prd;
    next.metadata.notes = "Current cycle human context";
    next.sources = [];
    const result = analysisDocumentText(composeAnalysisDocument(next));
    expect(next.intakeArchives).toHaveLength(1);
    expect(result).toContain("Current cycle human context");
    expect(result).not.toContain("ARCHIVED_ONLY_CONFIDENTIAL_NOTES");
    expect(result).toContain("Source record unavailable in the current cycle.");
    expect(result).toContain("literal quotation could not be verified");
  });

  it("preserves original quotation evidence and reports unverifiable markers instead of presenting them as validated", () => {
    const project = createDemoProject();
    const reference = project.prd!.requirements[0]!.sourceReferences[0]!;
    reference.shortEvidenceSnippet =
      "Una cita literal que no está en la fuente";
    const result = analysisDocumentText(composeAnalysisDocument(project));
    expect(result).toContain(
      `Original quotation: ${reference.shortEvidenceSnippet}`,
    );
    expect(result).toContain("literal quotation could not be verified");
  });

  it("explicitly rejects unsupported PDF glyphs without blocking the lossless DOCX download", async () => {
    const project = approved();
    project.metadata.name += " 漢字";
    await expect(
      generateCanonicalExports(
        project,
        "2026-11-03T12:00:00.000Z",
        "analysis-pdf",
      ),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_FILE" });
    const files = await generateCanonicalExports(
      project,
      "2026-11-03T12:00:00.000Z",
      "analysis-docx",
    );
    const word = await mammoth.extractRawText({
      buffer: Buffer.from(files[0]!.content),
    });
    expect(word.value).toContain("漢字");
  });

  it("requires approval before either renderer and does not perform network calls or mutate the project", async () => {
    const network = vi.fn(() => {
      throw new Error("Unexpected network call");
    });
    vi.stubGlobal("fetch", network);
    const project = approved();
    const before = structuredClone(project);
    const files = await generateCanonicalExports(
      project,
      "2026-11-03T12:00:00.000Z",
      "analysis-pdf",
    );
    expect(files).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
    expect(project).toEqual(before);
    project.prd!.sections[0]!.content += " Post-approval modification";
    for (const kind of ["analysis-docx", "analysis-pdf"]) {
      await expect(
        generateCanonicalExports(project, "2026-11-03T12:00:00.000Z", kind),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });
});
