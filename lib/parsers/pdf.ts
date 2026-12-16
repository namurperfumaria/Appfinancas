import type { ParsedTransaction } from "@/lib/domain/types";
import type { ParseOptions, ParseResult } from "./common";

/**
 * Extrator de PDF por layout de banco — previsto para a v1.1 (Nubank e Itaú primeiro).
 *
 * Contrato: recebe os bytes do PDF (nunca persistidos — LGPD/minimização),
 * extrai o texto por página e aplica o `PdfLayout` do banco detectado.
 *
 * TODO(v1.1): implementar com pdfjs-dist (texto com coordenadas) rodando no
 * navegador ou em rota de servidor; PDFs escaneados exigem OCR (v2).
 */
export interface PdfLayout {
  /** Identificador do layout, ex.: "nubank-fatura", "itau-extrato". */
  id: string;
  /** Retorna true se o texto da primeira página corresponde a este banco/layout. */
  matches(firstPageText: string): boolean;
  /** Converte as linhas de texto extraídas em lançamentos normalizados. */
  extract(pages: string[][], options: ParseOptions): ParsedTransaction[];
}

export interface PdfStatementParser {
  readonly format: "pdf";
  readonly layouts: PdfLayout[];
  parse(bytes: ArrayBuffer, options: ParseOptions): Promise<ParseResult>;
}

export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}

export const pdfParser: PdfStatementParser = {
  format: "pdf",
  layouts: [],
  async parse(): Promise<ParseResult> {
    throw new NotImplementedError(
      "Importação de PDF chega na v1.1 (Nubank e Itaú). Por enquanto, exporte o extrato em OFX ou CSV no app do banco.",
    );
  },
};
