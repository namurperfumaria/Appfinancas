import { csvParser } from "./csv";
import { isOfx, ofxParser } from "./ofx";
import { ParseError, type ParseOptions, type ParseResult, type StatementFormat } from "./common";

export * from "./common";
export { csvParser, tokenizeCsv, detectSeparator } from "./csv";
export { ofxParser, isOfx } from "./ofx";
export { pdfParser, NotImplementedError, type PdfLayout, type PdfStatementParser } from "./pdf";

/** Detecta o formato pelo nome do arquivo e, se necessário, pelo conteúdo. */
export function detectFormat(fileName: string, content?: string): StatementFormat | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "ofx" || ext === "qfx") return "ofx";
  if (ext === "csv" || ext === "txt") return content && isOfx(content) ? "ofx" : "csv";
  if (ext === "pdf") return "pdf";
  if (content) return isOfx(content) ? "ofx" : "csv";
  return null;
}

/** Faz o parse de um extrato textual (OFX ou CSV). PDF usa `pdfParser.parse(bytes)`. */
export function parseStatement(fileName: string, content: string, options: ParseOptions): ParseResult {
  const format = detectFormat(fileName, content);
  if (format === "ofx") return ofxParser.parse(content, options);
  if (format === "csv") return csvParser.parse(content, options);
  if (format === "pdf") throw new ParseError("Use pdfParser.parse(bytes) para PDF (disponível na v1.1).");
  throw new ParseError("Formato não suportado. Envie OFX ou CSV.");
}
