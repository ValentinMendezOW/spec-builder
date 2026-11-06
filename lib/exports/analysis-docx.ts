import {
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  TableLayoutType,
} from "docx";
import type { AnalysisDocument } from "@/lib/exports/analysis-document";

const INK = "070E46";
const BORDER = "CAD1D8";
const SURFACE = "F7F8F8";

export async function analysisToDocx(
  analysis: AnalysisDocument,
): Promise<Uint8Array> {
  const document = new Document({
    creator: "SpecBuilder",
    title: analysis.title,
    description: `${analysis.projectId} / ${analysis.documentId} / ${analysis.version}`,
    styles: {
      default: {
        document: {
          run: { font: "Liberation Sans", size: 22, color: "000000" },
          paragraph: { spacing: { after: 120, line: 276 } },
        },
        title: {
          run: {
            font: "Liberation Sans",
            size: 40,
            bold: true,
            color: INK,
          },
          paragraph: { spacing: { after: 240 } },
        },
        heading1: {
          run: {
            font: "Liberation Sans",
            size: 28,
            bold: true,
            color: INK,
          },
          paragraph: { spacing: { before: 280, after: 160 }, keepNext: true },
        },
        heading2: {
          run: {
            font: "Liberation Sans",
            size: 23,
            bold: true,
            color: INK,
          },
          paragraph: { spacing: { before: 180, after: 100 }, keepNext: true },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${analysis.title} / v${analysis.version} / `,
                    size: 18,
                  }),
                  new TextRun({
                    children: [
                      PageNumber.CURRENT,
                      " / ",
                      PageNumber.TOTAL_PAGES,
                    ],
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
        },
        children: analysis.blocks.map((block) => {
          if (block.kind === "record" && block.rows?.length) {
            return new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              columnWidths: [2520, 7560],
              layout: TableLayoutType.FIXED,
              borders: Object.fromEntries(
                [
                  "top",
                  "bottom",
                  "left",
                  "right",
                  "insideHorizontal",
                  "insideVertical",
                ].map((edge) => [
                  edge,
                  { style: BorderStyle.SINGLE, size: 4, color: BORDER },
                ]),
              ),
              rows: block.rows.map(
                ({ label, value }, rowIndex) =>
                  new TableRow({
                    cantSplit: true,
                    children: [
                      new TableCell({
                        width: { size: 2520, type: WidthType.DXA },
                        shading: { fill: SURFACE },
                        margins: {
                          top: 100,
                          bottom: 100,
                          left: 120,
                          right: 120,
                        },
                        children: [
                          new Paragraph({
                            children: [
                              new TextRun({
                                text: `${label}:`,
                                bold: true,
                                color: INK,
                              }),
                            ],
                            keepNext: rowIndex < block.rows!.length - 1,
                            spacing: { after: 0 },
                          }),
                        ],
                      }),
                      new TableCell({
                        width: { size: 7560, type: WidthType.DXA },
                        margins: {
                          top: 100,
                          bottom: 100,
                          left: 120,
                          right: 120,
                        },
                        children: value
                          .split("\n")
                          .map(
                            (text) =>
                              new Paragraph({
                                text,
                                keepNext: rowIndex < block.rows!.length - 1,
                                spacing: { after: 0 },
                              }),
                          ),
                      }),
                    ],
                  }),
              ),
            });
          }
          return new Paragraph({
            text: block.text,
            heading:
              block.kind === "title"
                ? HeadingLevel.TITLE
                : block.kind === "heading"
                  ? HeadingLevel.HEADING_1
                  : block.kind === "subheading"
                    ? HeadingLevel.HEADING_2
                    : undefined,
            indent:
              block.kind === "quote" ? { left: 240, right: 240 } : undefined,
            spacing: block.kind === "quote" ? { after: 140 } : undefined,
            widowControl: true,
          });
        }),
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(document));
}
