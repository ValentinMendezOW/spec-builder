import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { AnalysisDocument } from "@/lib/exports/analysis-document";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const BODY_BOTTOM = 66;
const BLACK = rgb(0, 0, 0);
const INK = rgb(7 / 255, 14 / 255, 70 / 255);
const BORDER = rgb(202 / 255, 209 / 255, 216 / 255);
const SURFACE = rgb(247 / 255, 248 / 255, 248 / 255);
let fonts: Promise<Buffer[]> | undefined;

function loadFonts() {
  return (fonts ??= Promise.all([
    readFile(
      path.join(process.cwd(), "lib/exports/fonts/LiberationSans-Regular.ttf"),
    ),
    readFile(
      path.join(process.cwd(), "lib/exports/fonts/LiberationSans-Bold.ttf"),
    ),
  ]));
}

function checkCharacters(text: string, font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  const unsupported = [
    ...new Set(
      [...text].filter(
        (char) =>
          !/[\r\n\t]/.test(char) && !supported.has(char.codePointAt(0)!),
      ),
    ),
  ];
  if (unsupported.length)
    throw Object.assign(
      new Error(
        `The analysis PDF font does not support these characters: ${unsupported.map((char) => `U+${char.codePointAt(0)!.toString(16).toUpperCase()}`).join(", ")}. Use the DOCX export to preserve the original text.`,
      ),
      { code: "UNSUPPORTED_FILE" },
    );
}

/** Wrap by measured glyph width, including long IDs/URLs without truncation. */
function wrap(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replaceAll("\t", "    ").split(/\r\n|\r|\n/)) {
    let line = "";
    for (const token of paragraph.match(/\S+\s*|\s+/g) ?? [""]) {
      if (font.widthOfTextAtSize(line + token, size) <= maxWidth) {
        line += token;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = "";
      for (const char of token) {
        if (font.widthOfTextAtSize(line + char, size) > maxWidth) {
          lines.push(line.trimEnd());
          line = "";
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export async function analysisToPdf(
  analysis: AnalysisDocument,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(analysis.title);
  pdf.setAuthor("SpecBuilder");
  pdf.setSubject(
    `${analysis.projectId} / ${analysis.documentId} / ${analysis.version}`,
  );
  pdf.setLanguage(analysis.language === "Spanish" ? "es-MX" : "en");
  pdf.setCreationDate(new Date(analysis.updatedAt));
  pdf.setModificationDate(new Date(analysis.updatedAt));
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await pdf.embedFont(regularBytes!, { subset: true });
  const bold = await pdf.embedFont(boldBytes!, { subset: true });
  let page: PDFPage;
  let y = PAGE_HEIGHT - MARGIN;
  const newPage = () => {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - MARGIN;
  };
  newPage();
  const recordHeight = (
    rows: NonNullable<AnalysisDocument["blocks"][number]["rows"]>,
  ) => {
    const width = PAGE_WIDTH - 2 * MARGIN;
    return rows.reduce(
      (height, { label, value }) =>
        height +
        14 +
        13.5 *
          Math.max(
            wrap(`${label}:`, bold, 10, width * 0.25 - 14).length,
            wrap(value, regular, 10, width * 0.75 - 14).length,
          ),
      0,
    );
  };
  const layout = analysis.blocks.map((block) => {
    const font = ["title", "heading", "subheading"].includes(block.kind)
      ? bold
      : regular;
    const size =
      block.kind === "title"
        ? 20
        : block.kind === "heading"
          ? 14
          : block.kind === "subheading"
            ? 11.5
            : 10.5;
    const lineHeight = size * 1.35;
    const indent = block.kind === "quote" ? 12 : 0;
    checkCharacters(block.text, font);
    const lines = wrap(
      block.text,
      font,
      size,
      PAGE_WIDTH - 2 * MARGIN - 2 * indent,
    );
    const before =
      block.kind === "heading" ? 14 : block.kind === "subheading" ? 6 : 0;
    return { block, font, size, lineHeight, indent, lines, before };
  });
  for (const [index, item] of layout.entries()) {
    const { block, font, size, lineHeight, indent, lines, before } = item;
    if (block.kind === "record" && block.rows?.length) {
      const height = recordHeight(block.rows);
      if (
        height <= PAGE_HEIGHT - MARGIN - BODY_BOTTOM &&
        y - height < BODY_BOTTOM
      )
        newPage();
      const width = PAGE_WIDTH - 2 * MARGIN;
      const labelWidth = width * 0.25;
      const padding = 7;
      const recordSize = 10;
      const recordLineHeight = 13.5;
      for (const { label, value } of block.rows) {
        checkCharacters(label, bold);
        checkCharacters(value, regular);
        const labelLines = wrap(
          `${label}:`,
          bold,
          recordSize,
          labelWidth - 2 * padding,
        );
        const valueLines = wrap(
          value,
          regular,
          recordSize,
          width - labelWidth - 2 * padding,
        );
        const count = Math.max(labelLines.length, valueLines.length);
        let offset = 0;
        while (offset < count) {
          const remaining = count - offset;
          if (
            y - (Math.min(remaining, 2) * recordLineHeight + 2 * padding) <
            BODY_BOTTOM
          )
            newPage();
          const fitting = Math.max(
            1,
            Math.floor((y - BODY_BOTTOM - 2 * padding) / recordLineHeight),
          );
          const taken = Math.min(remaining, fitting);
          const height = taken * recordLineHeight + 2 * padding;
          page!.drawRectangle({
            x: MARGIN,
            y: y - height,
            width: labelWidth,
            height,
            color: SURFACE,
          });
          page!.drawRectangle({
            x: MARGIN,
            y: y - height,
            width,
            height,
            borderColor: BORDER,
            borderWidth: 0.5,
          });
          page!.drawLine({
            start: { x: MARGIN + labelWidth, y },
            end: { x: MARGIN + labelWidth, y: y - height },
            color: BORDER,
            thickness: 0.5,
          });
          for (const [column, columnLines] of [
            labelLines,
            valueLines,
          ].entries()) {
            columnLines
              .slice(offset, offset + taken)
              .forEach((line, lineIndex) => {
                if (line)
                  page!.drawText(line, {
                    x: MARGIN + padding + (column ? labelWidth : 0),
                    y: y - padding - (lineIndex + 1) * recordLineHeight,
                    size: recordSize,
                    font: column ? regular : bold,
                    color: column ? BLACK : INK,
                  });
              });
          }
          y -= height;
          offset += taken;
        }
      }
      y -= 12;
      continue;
    }
    // Include intervening subheadings and spacing; a fixed reserve can still
    // orphan the parent heading when the next subheading moves to another page.
    const isHeading = ["title", "heading", "subheading"].includes(block.kind);
    let keepAfter = 0;
    let bodyLines = 0;
    if (isHeading) {
      for (const next of layout.slice(index + 1)) {
        if (next.block.kind === "heading" || next.block.kind === "title") break;
        if (next.block.kind === "record" && next.block.rows?.length) {
          const height = recordHeight(next.block.rows);
          keepAfter +=
            Math.min(height, PAGE_HEIGHT - MARGIN - BODY_BOTTOM - 60) + 12;
          break;
        }
        const isSubheading = next.block.kind === "subheading";
        const count = isSubheading
          ? next.lines.length
          : Math.min(next.lines.length, 3 - bodyLines);
        keepAfter += next.before + count * next.lineHeight + 7;
        if (!isSubheading) bodyLines += count;
        if (bodyLines >= 3) break;
      }
    }
    if (
      y -
        before -
        (isHeading ? lines.length : Math.min(lines.length, 2)) * lineHeight -
        7 -
        keepAfter <
      BODY_BOTTOM
    )
      newPage();
    y -= before;
    for (const line of lines) {
      if (y - lineHeight < BODY_BOTTOM) newPage();
      y -= lineHeight;
      if (line)
        page!.drawText(line, {
          x: MARGIN + indent,
          y,
          size,
          font,
          color: BLACK,
        });
    }
    y -= 7;
  }
  const pages = pdf.getPages();
  pages.forEach((current, index) => {
    current.drawText(`${analysis.title} / v${analysis.version}`, {
      x: MARGIN,
      y: 35,
      font: regular,
      size: 8,
      color: BLACK,
    });
    const number = `${index + 1} / ${pages.length}`;
    current.drawText(number, {
      x: PAGE_WIDTH - MARGIN - regular.widthOfTextAtSize(number, 8),
      y: 35,
      font: regular,
      size: 8,
      color: BLACK,
    });
  });
  return pdf.save({ useObjectStreams: false });
}
