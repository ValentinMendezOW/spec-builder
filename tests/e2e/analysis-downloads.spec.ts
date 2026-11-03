import { mkdir, readFile } from "node:fs/promises";
import { expect, test, type APIRequestContext } from "@playwright/test";
import mammoth from "mammoth";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import type PdfParse from "pdf-parse";
import { PDFDocument } from "pdf-lib";
import type { CanonicalProject } from "@/lib/schemas";
import { configuredBrdReviewer } from "@/lib/workflow/approval-policy";
import {
  analysisDocumentText,
  composeAnalysisDocument,
} from "@/lib/exports/analysis-document";
import { demoIntakeAnswer } from "@/tests/e2e/demo-intake";

async function action(
  request: APIRequestContext,
  projectId: string,
  name: string,
  payload: Record<string, unknown> = {},
) {
  const response = await request.post(`/api/projects/${projectId}/actions`, {
    data: { action: name, payload },
  });
  const body = await response.json();
  expect(
    response.ok(),
    `${name}: ${response.status()} ${body.error?.message ?? ""}`,
  ).toBe(true);
  return body.data as CanonicalProject;
}

/** Follow the existing public workflow; synthetic examples remain provider-free. */
async function approveExample(
  request: APIRequestContext,
  project: CanonicalProject,
) {
  const projectId = project.metadata.projectId;
  project = await action(request, projectId, "START_NEW_VERSION", {
    reason:
      "Exercise the full synthetic review and approval workflow before testing analysis downloads.",
    outputLanguage: project.metadata.outputLanguage,
    actorDisplayName: "Export regression reviewer",
  });
  project = await action(request, projectId, "RUN_READINESS");
  for (const question of project.clarificationQuestions.filter((entry) =>
    ["Open", "Deferred"].includes(entry.status),
  )) {
    project = await action(request, projectId, "ANSWER_CLARIFICATION", {
      questionId: question.questionId,
      disposition: "Answered",
      response: demoIntakeAnswer(question),
      actorDisplayName: "Export regression reviewer",
    });
  }
  project = await action(request, projectId, "GENERATE_PRD");
  project = await action(request, projectId, "RUN_REVIEW");
  if (project.workflowRuns.at(-1)?.state === "REVISION_REQUIRED")
    project = await action(request, projectId, "APPLY_REVISION");
  project = await action(request, projectId, "APPROVE_PRD", {
    version: project.prd!.version,
    confirmed: true,
    actorId: "export-regression-reviewer",
    actorDisplayName:
      configuredBrdReviewer(project) ?? "Export regression reviewer",
    approvalRationale:
      "Explicit test-user approval of this synthetic document version after the deterministic review.",
  });
  expect(project.prd?.status).toBe("Approved");
  expect(project.prd?.approval?.actorType).toBe("Human");
  expect(project.modelUsage).toEqual([]);
  return project;
}

function compact(value: string) {
  return value.replace(/\s/g, "");
}

async function pdfBody(buffer: Buffer) {
  const parse = pdfParse as typeof PdfParse;
  const parsed = await parse(buffer, {
    pagerender: async (page: {
      getTextContent: () => Promise<{
        items: Array<{ str: string; transform: number[] }>;
      }>;
    }) => {
      const content = await page.getTextContent();
      return content.items
        .filter((item) => (item.transform[5] ?? 0) > 50)
        .map((item) => item.str)
        .join("\n");
    },
  });
  return parsed.text;
}

for (const uiLanguage of ["en", "es"] as const) {
  for (const outputLanguage of ["English", "Spanish"] as const) {
    test(`${uiLanguage} interface downloads equivalent approved ${outputLanguage} analysis DOCX and PDF`, async ({
      page,
      request,
    }) => {
      test.setTimeout(90_000);
      const createdResponse = await request.post("/api/projects/examples/brd", {
        data: { language: outputLanguage === "Spanish" ? "es" : "en" },
      });
      expect(createdResponse.status()).toBe(201);
      const created = (await createdResponse.json()).data as CanonicalProject;
      const projectId = created.metadata.projectId;
      try {
        const approved = await approveExample(request, created);
        expect(approved.prd?.language).toBe(outputLanguage);
        const before = (
          await (await request.get(`/api/projects/${projectId}`)).json()
        ).data;
        const expectedText = analysisDocumentText(
          composeAnalysisDocument(approved),
        );
        const title =
          uiLanguage === "es" ? "Documento de Análisis" : "Analysis Document";
        const documentTitle =
          outputLanguage === "Spanish"
            ? "Documento de Análisis"
            : "Analysis Document";
        const downloadLabel = uiLanguage === "es" ? "Descargar" : "Download";
        await page.goto(`/?project=${projectId}&view=exports`);
        await page.getByTestId("interface-language").selectOption(uiLanguage);
        await page
          .getByRole("textbox", {
            name:
              uiLanguage === "es" ? "Buscar una exportación" : "Find an export",
          })
          .fill(title);
        const list = page.getByTestId("exports-list");
        await expect(
          list.getByRole("heading", { name: title, exact: true }),
        ).toHaveCount(2);
        await expect(page.getByTestId("export-approval-lock")).toHaveCount(0);
        const results = new Map<string, Buffer>();
        await mkdir(".runtime/analysis-browser-downloads", { recursive: true });
        for (const format of ["DOCX", "PDF"] as const) {
          const kind = `analysis-${format.toLowerCase()}`;
          const responsePromise = page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname ===
              `/api/projects/${projectId}/exports/${kind}`,
          );
          const downloadPromise = page.waitForEvent("download");
          await list
            .getByRole("link", {
              name: `${downloadLabel} ${title} ${format}`,
              exact: true,
            })
            .click();
          const [response, download] = await Promise.all([
            responsePromise,
            downloadPromise,
          ]);
          expect(response.status()).toBe(200);
          const headers = response.headers();
          expect(headers["content-type"]).toBe(
            format === "PDF"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          );
          expect(headers["content-disposition"]).toMatch(
            /attachment; filename="[a-z0-9-]+-analysis-document\.(pdf|docx)"/,
          );
          expect(headers["x-correlation-id"]).toBeTruthy();
          expect(download.suggestedFilename()).toMatch(
            new RegExp(
              `^[a-z0-9-]+-analysis-document\\.${format.toLowerCase()}$`,
            ),
          );
          const filename = `.runtime/analysis-browser-downloads/ui-${uiLanguage}-document-${outputLanguage.toLowerCase()}.${format.toLowerCase()}`;
          await download.saveAs(filename);
          const bytes = await readFile(filename);
          expect(bytes.subarray(0, format === "PDF" ? 5 : 2).toString()).toBe(
            format === "PDF" ? "%PDF-" : "PK",
          );
          results.set(format, bytes);
        }
        const docx = await mammoth.extractRawText({
          buffer: results.get("DOCX")!,
        });
        const pdf = await PDFDocument.load(results.get("PDF")!);
        const pdfText = await pdfBody(results.get("PDF")!);
        expect(pdf.getTitle()).toBe(documentTitle);
        expect(pdf.getPageCount()).toBeGreaterThan(1);
        expect(docx.value.trimStart().startsWith(documentTitle)).toBe(true);
        expect(compact(docx.value)).toBe(compact(expectedText));
        expect(compact(pdfText)).toBe(compact(expectedText));
        const citation =
          approved.prd!.requirements[0]!.sourceReferences[0]!
            .shortEvidenceSnippet;
        expect(docx.value).toContain(citation);
        expect(compact(pdfText)).toContain(compact(citation));
        const after = (
          await (await request.get(`/api/projects/${projectId}`)).json()
        ).data;
        expect(after).toEqual(before);
        expect(after.metadata.outputLanguage).toBe(outputLanguage);
        expect(after.modelUsage).toEqual([]);
      } finally {
        expect((await request.delete(`/api/projects/${projectId}`)).ok()).toBe(
          true,
        );
      }
    });
  }
}
