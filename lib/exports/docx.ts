import {
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { PRDDocument } from "@/lib/schemas";

export async function prdToDocx(prd: PRDDocument): Promise<Uint8Array> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({ text: prd.title, heading: HeadingLevel.TITLE }),
    new Paragraph({
      text:
        prd.status === "Approved" ? "HUMAN-APPROVED" : "HUMAN REVIEW REQUIRED",
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({ text: `Version: ${prd.version}` }),
    new Paragraph({ text: `Status: ${prd.status}` }),
    new Paragraph({ text: `Updated: ${prd.updatedAt}` }),
    new Paragraph({ children: [new PageBreak()] }),
  ];

  for (const section of [...prd.sections].sort((a, b) => a.order - b.order)) {
    children.push(
      new Paragraph({ text: section.title, heading: HeadingLevel.HEADING_1 }),
    );
    children.push(
      new Paragraph({
        text:
          section.content || "MISSING: no source-backed content is available.",
      }),
    );
    for (const requirementId of section.requirementIds) {
      const requirement = prd.requirements.find(
        (candidate) => candidate.requirementId === requirementId,
      );
      if (!requirement) continue;
      const sources = requirement.inference
        ? "INFERRED: confirmation required"
        : requirement.sourceReferences
            .map((reference) => `${reference.documentId}/${reference.chunkId}`)
            .join(", ");
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: requirement.requirementId,
                          bold: true,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  children: [new Paragraph({ text: requirement.title })],
                }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({
                  children: [
                    new Paragraph({
                      text: `${requirement.category} / ${requirement.priority}`,
                    }),
                  ],
                }),
                new TableCell({
                  children: [
                    new Paragraph({ text: requirement.requirementStatement }),
                  ],
                }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({
                  children: [new Paragraph({ text: "Sources" })],
                }),
                new TableCell({ children: [new Paragraph({ text: sources })] }),
              ],
            }),
          ],
        }),
      );
      children.push(
        new Paragraph({
          text: "Acceptance criteria",
          heading: HeadingLevel.HEADING_3,
        }),
      );
      for (const criterion of requirement.acceptanceCriteria) {
        children.push(
          new Paragraph({ text: criterion.statement, bullet: { level: 0 } }),
        );
      }
    }
  }

  children.push(
    new Paragraph({ text: "Open questions", heading: HeadingLevel.HEADING_1 }),
  );
  for (const question of prd.openQuestions) {
    children.push(
      new Paragraph({
        text: `${question.status}: ${question.question}${question.answer ? ` Answer: ${question.answer}` : ""}`,
        bullet: { level: 0 },
      }),
    );
  }
  children.push(
    new Paragraph({ text: "Decision log", heading: HeadingLevel.HEADING_1 }),
  );
  for (const decision of prd.decisions) {
    children.push(
      new Paragraph({
        text: `${decision.status}: ${decision.title}. ${decision.decision}`,
        bullet: { level: 0 },
      }),
    );
  }
  children.push(
    new Paragraph({ text: "Source appendix", heading: HeadingLevel.HEADING_1 }),
  );
  for (const documentId of prd.sourceAppendix)
    children.push(new Paragraph({ text: documentId, bullet: { level: 0 } }));

  const document = new Document({
    creator: "SpecBuilder",
    title: prd.title,
    description:
      "AI-assisted requirements draft; human review status is included in the document.",
    sections: [{ properties: {}, children }],
  });
  return new Uint8Array(await Packer.toBuffer(document));
}
