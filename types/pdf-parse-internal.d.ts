declare module "pdf-parse/lib/pdf-parse.js" {
  export interface PdfParseResult {
    numpages: number;
    text: string;
  }

  const parse: (data: Buffer | Uint8Array) => Promise<PdfParseResult>;
  export default parse;
}
