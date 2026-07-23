import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import {
  DEMO_SOURCE_PACK,
  type DemoSourceBlock,
  type DemoSourceDefinition,
} from "../fixtures/demo-source-pack";

const OUTPUT_DIR = path.join(process.cwd(), "public", "demo-sources");
const CONTENT_WIDTH_DXA = 9360;
const TABLE_INDENT_DXA = 120;
const CELL_MARGINS_DXA = { top: 80, bottom: 80, left: 120, right: 120 };
const BLUE = "2E74B5";
const DARK_BLUE = "1F4D78";
const INK = "0B2545";
const BODY = "1B1F23";
const MUTED = "5D6775";
const LIGHT_BORDER = "D8DEE8";
const LIGHT_FILL = "F2F4F7";
const CALLOUT_FILL = "F4F6F9";

const tableBorders = {
  top: { style: BorderStyle.SINGLE, color: LIGHT_BORDER, size: 4 },
  bottom: { style: BorderStyle.SINGLE, color: LIGHT_BORDER, size: 4 },
  left: { style: BorderStyle.SINGLE, color: LIGHT_BORDER, size: 4 },
  right: { style: BorderStyle.SINGLE, color: LIGHT_BORDER, size: 4 },
  insideHorizontal: {
    style: BorderStyle.SINGLE,
    color: LIGHT_BORDER,
    size: 4,
  },
  insideVertical: {
    style: BorderStyle.SINGLE,
    color: LIGHT_BORDER,
    size: 4,
  },
} as const;

function textRun(
  text: string,
  options: {
    bold?: boolean;
    italic?: boolean;
    color?: string;
    size?: number;
  } = {},
): TextRun {
  return new TextRun({
    text,
    font: "Calibri",
    color: options.color ?? BODY,
    size: options.size ?? 22,
    bold: options.bold,
    italics: options.italic,
  });
}

function masthead(source: DemoSourceDefinition): Paragraph[] {
  const metadata = [
    ["To", source.preparedFor],
    ["From", source.preparedBy],
    ["Date", source.date],
    ["Document", `${source.documentCode} | ${source.documentType}`],
    ["Status", source.status],
  ] as const;

  return [
    new Paragraph({
      style: "MemoTitle",
      children: [
        textRun(source.title, { bold: true, color: "000000", size: 46 }),
      ],
    }),
    new Paragraph({
      style: "MemoSubtitle",
      children: [textRun(source.subtitle, { color: MUTED, size: 28 })],
    }),
    ...metadata.map(
      ([label, value]) =>
        new Paragraph({
          style: "MemoMetadata",
          children: [
            textRun(`${label}: `, { bold: true, color: "000000" }),
            textRun(value, { color: "000000" }),
          ],
        }),
    ),
    new Paragraph({
      border: {
        bottom: {
          style: BorderStyle.SINGLE,
          color: BLUE,
          size: 12,
          space: 8,
        },
      },
      spacing: { before: 100, after: 220 },
    }),
  ];
}

function bodyParagraph(text: string): Paragraph {
  return new Paragraph({ style: "Normal", children: [textRun(text)] });
}

function listParagraph(text: string, kind: "bullet" | "numbered"): Paragraph {
  return new Paragraph({
    style: "ListParagraph",
    numbering: {
      reference: kind === "bullet" ? "demo-bullets" : "demo-numbers",
      level: 0,
    },
    children: [textRun(text)],
  });
}

function tableCell(text: string, widthDxa: number, header: boolean): TableCell {
  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: header
      ? { type: ShadingType.CLEAR, color: "auto", fill: LIGHT_FILL }
      : undefined,
    margins: CELL_MARGINS_DXA,
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0, line: 260, lineRule: "auto" },
        children: [textRun(text, { bold: header, color: header ? INK : BODY })],
      }),
    ],
  });
}

function dataTable(block: Extract<DemoSourceBlock, { kind: "table" }>): Table {
  const makeRow = (values: readonly string[], header: boolean) =>
    new TableRow({
      tableHeader: header,
      cantSplit: true,
      children: values.map((value, index) =>
        tableCell(value, block.widthsDxa[index] ?? 0, header),
      ),
    });
  const rows = [
    makeRow(block.headers, true),
    ...block.rows.map((row) => makeRow(row, false)),
  ];
  return new Table({
    rows,
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    indent: { size: TABLE_INDENT_DXA, type: WidthType.DXA },
    columnWidths: [...block.widthsDxa],
    layout: TableLayoutType.FIXED,
    margins: CELL_MARGINS_DXA,
    borders: tableBorders,
  });
}

function callout(
  block: Extract<DemoSourceBlock, { kind: "callout" }>,
): Paragraph[] {
  return [
    new Paragraph({
      style: "CalloutLabel",
      children: [textRun(block.label, { bold: true, color: DARK_BLUE })],
    }),
    new Paragraph({
      style: "CalloutBody",
      children: [textRun(block.text)],
    }),
  ];
}

function blockChildren(block: DemoSourceBlock): Array<Paragraph | Table> {
  if (block.kind === "paragraph") return [bodyParagraph(block.text)];
  if (block.kind === "bullets")
    return block.items.map((item) => listParagraph(item, "bullet"));
  if (block.kind === "numbered")
    return block.items.map((item) => listParagraph(item, "numbered"));
  if (block.kind === "callout") return callout(block);
  return [dataTable(block)];
}

function createDocument(source: DemoSourceDefinition): Document {
  const children: Array<Paragraph | Table> = [...masthead(source)];
  for (const section of source.sections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [
          textRun(section.heading, { bold: true, color: BLUE, size: 32 }),
        ],
      }),
    );
    for (const block of section.blocks) {
      children.push(...blockChildren(block));
      if (block.kind === "table") {
        children.push(new Paragraph({ spacing: { before: 0, after: 40 } }));
      }
    }
  }

  return new Document({
    creator: "SpecBuilder",
    lastModifiedBy: "SpecBuilder",
    title: source.title,
    subject: source.documentType,
    description: `${source.documentType} for Alta Digital PyME: Expediente Único.`,
    keywords: "SpecBuilder, Alta Digital PyME, Expediente Único",
    revision: 1,
    styles: {
      default: {
        document: {
          run: { font: "Calibri", size: 22, color: BODY },
          paragraph: {
            spacing: { before: 0, after: 120, line: 264, lineRule: "auto" },
          },
        },
        heading1: {
          run: { font: "Calibri", size: 32, bold: true, color: BLUE },
          paragraph: {
            spacing: { before: 320, after: 160 },
            keepNext: true,
            keepLines: true,
          },
        },
        heading2: {
          run: { font: "Calibri", size: 26, bold: true, color: BLUE },
          paragraph: {
            spacing: { before: 240, after: 120 },
            keepNext: true,
            keepLines: true,
          },
        },
        heading3: {
          run: { font: "Calibri", size: 24, bold: true, color: DARK_BLUE },
          paragraph: {
            spacing: { before: 160, after: 80 },
            keepNext: true,
            keepLines: true,
          },
        },
        listParagraph: {
          run: { font: "Calibri", size: 22, color: BODY },
          paragraph: {
            spacing: { before: 0, after: 160, line: 280, lineRule: "auto" },
          },
        },
      },
      paragraphStyles: [
        {
          id: "Normal",
          name: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { font: "Calibri", size: 22, color: BODY },
          paragraph: {
            spacing: { before: 0, after: 120, line: 264, lineRule: "auto" },
          },
        },
        {
          id: "MemoKicker",
          name: "Memo Kicker",
          basedOn: "Normal",
          next: "MemoTitle",
          quickFormat: true,
          run: { font: "Calibri", size: 20, bold: true, color: BLUE },
          paragraph: { spacing: { before: 0, after: 40 }, keepNext: true },
        },
        {
          id: "MemoTitle",
          name: "Memo Title",
          basedOn: "Normal",
          next: "MemoSubtitle",
          quickFormat: true,
          run: { font: "Calibri", size: 46, bold: true, color: "000000" },
          paragraph: { spacing: { before: 0, after: 80 }, keepNext: true },
        },
        {
          id: "MemoSubtitle",
          name: "Memo Subtitle",
          basedOn: "Normal",
          next: "MemoMetadata",
          quickFormat: true,
          run: { font: "Calibri", size: 28, color: MUTED },
          paragraph: { spacing: { before: 0, after: 280 }, keepNext: true },
        },
        {
          id: "MemoMetadata",
          name: "Memo Metadata",
          basedOn: "Normal",
          next: "MemoMetadata",
          quickFormat: true,
          run: { font: "Calibri", size: 22, color: "000000" },
          paragraph: {
            spacing: { before: 0, after: 40, line: 240, lineRule: "auto" },
            keepNext: true,
          },
        },
        {
          id: "CalloutLabel",
          name: "Callout Label",
          basedOn: "Normal",
          next: "CalloutBody",
          quickFormat: true,
          run: { font: "Calibri", size: 22, bold: true, color: DARK_BLUE },
          paragraph: {
            shading: {
              type: ShadingType.CLEAR,
              color: "auto",
              fill: CALLOUT_FILL,
            },
            border: {
              top: { style: BorderStyle.SINGLE, color: LIGHT_BORDER, size: 4 },
              left: { style: BorderStyle.SINGLE, color: BLUE, size: 18 },
              right: {
                style: BorderStyle.SINGLE,
                color: LIGHT_BORDER,
                size: 4,
              },
            },
            indent: { left: 220, right: 220 },
            spacing: { before: 80, after: 80 },
            keepNext: true,
          },
        },
        {
          id: "CalloutBody",
          name: "Callout Body",
          basedOn: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { font: "Calibri", size: 22, color: BODY },
          paragraph: {
            shading: {
              type: ShadingType.CLEAR,
              color: "auto",
              fill: CALLOUT_FILL,
            },
            border: {
              left: { style: BorderStyle.SINGLE, color: BLUE, size: 18 },
              right: {
                style: BorderStyle.SINGLE,
                color: LIGHT_BORDER,
                size: 4,
              },
              bottom: {
                style: BorderStyle.SINGLE,
                color: LIGHT_BORDER,
                size: 4,
              },
            },
            indent: { left: 220, right: 220 },
            spacing: { before: 0, after: 200, line: 280, lineRule: "auto" },
          },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: "demo-bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "\u2022",
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: {
                  indent: { left: 720, hanging: 360 },
                  spacing: {
                    before: 0,
                    after: 160,
                    line: 280,
                    lineRule: "auto",
                  },
                },
                run: { font: "Calibri", size: 22, color: BODY },
              },
            },
          ],
        },
        {
          reference: "demo-numbers",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: {
                  indent: { left: 720, hanging: 360 },
                  spacing: {
                    before: 0,
                    after: 160,
                    line: 280,
                    lineRule: "auto",
                  },
                },
                run: { font: "Calibri", size: 22, color: BODY },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 12240,
              height: 15840,
              orientation: PageOrientation.PORTRAIT,
            },
            margin: {
              top: 1440,
              right: 1440,
              bottom: 1440,
              left: 1440,
              header: 708,
              footer: 708,
              gutter: 0,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  textRun(
                    `SPECBUILDER | ${source.documentCode}`,
                    { bold: true, color: MUTED, size: 18 },
                  ),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  textRun("Page ", {
                    color: MUTED,
                    size: 18,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: "Calibri",
                    color: MUTED,
                    size: 18,
                  }),
                  textRun(" of ", { color: MUTED, size: 18 }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: "Calibri",
                    color: MUTED,
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
}

async function main(): Promise<void> {
  await mkdir(OUTPUT_DIR, { recursive: true });
  for (const source of DEMO_SOURCE_PACK) {
    const buffer = await Packer.toBuffer(createDocument(source));
    await writeFile(path.join(OUTPUT_DIR, source.filename), buffer);
    console.log(`Generated ${source.filename} (${buffer.length} bytes)`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
