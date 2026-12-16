import type { ParsedTransaction } from "@/lib/domain/types";

export type StatementFormat = "ofx" | "csv" | "pdf";

export interface ParseOptions {
  accountId: string;
  /**
   * Fatura de cartão: compras vêm positivas no arquivo e precisam virar saída.
   * Se omitido, o parser tenta detectar (ex.: CSV de fatura Nubank/C6, OFX CREDITCARDMSGSRSV1).
   */
  creditCard?: boolean;
}

export interface ParseResult {
  format: StatementFormat;
  transactions: ParsedTransaction[];
  warnings: string[];
  /** Perfil detectado (ex.: "nubank-conta", "itau", "ofx-sgml"). */
  profile?: string;
  account?: {
    bankId?: string;
    /** Número da conta mascarado (LGPD: nunca guardar completo). */
    maskedAccount?: string;
    balance?: number;
    balanceDate?: string;
    creditCard?: boolean;
  };
}

export interface StatementParser {
  readonly format: StatementFormat;
  parse(content: string, options: ParseOptions): ParseResult;
}

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Converte datas comuns em extratos brasileiros para "AAAA-MM-DD".
 * Aceita dd/mm/aaaa, dd/mm/aa, dd-mm-aaaa, dd.mm.aaaa, aaaa-mm-dd, aaaa/mm/dd,
 * aaaammdd (OFX) e variantes com horário. Retorna null se não reconhecer.
 */
export function parseDate(raw: string): string | null {
  const s = raw.trim().replace(/^"|"$/g, "");
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) {
    let y = +m[3];
    if (m[3].length === 2) y += 2000;
    const [d, mo] = [+m[1], +m[2]];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  return null;
}

/**
 * Converte valores monetários para número.
 * Aceita "1.234,56", "-1.234,56", "R$ 1.234,56", "-1234.56", "1,234.56",
 * "(123,45)", "123,45 D" / "123,45 C", "- R$ 10,00", "12.500" (milhar BR).
 * Retorna null se não for um número.
 */
export function parseAmount(raw: string): number | null {
  let s = raw.trim().replace(/^"|"$/g, "").replace(/\u00a0/g, " ");
  if (!s) return null;
  let negative = false;
  // sufixo D/C (débito/crédito) usado por alguns bancos
  const dc = s.match(/\s*([DC])$/i);
  if (dc && /\d/.test(s)) {
    if (dc[1].toUpperCase() === "D") negative = true;
    s = s.slice(0, dc.index);
  }
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/R\$/gi, "").replace(/\s+/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let normalized: string;
  if (lastComma >= 0 && lastDot >= 0) {
    // o separador que aparece por último é o decimal
    normalized =
      lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    normalized = parts.length > 2 ? parts.join("") : s.replace(",", ".");
  } else if (lastDot >= 0) {
    // "12.500" ou "1.234.567" = milhar (padrão BR); "1234.56" = decimal
    normalized = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s;
    if ((s.match(/\./g) ?? []).length > 1 && !/^\d{1,3}(\.\d{3})+$/.test(s)) return null;
  } else {
    normalized = s;
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  const value = Math.round(n * 100) / 100;
  return negative ? -value : value;
}

/**
 * Decodifica bytes de extrato: tenta UTF-8 estrito e cai para Windows-1252
 * (comum em OFX/CSV de bancos brasileiros). Remove BOM.
 */
export function decodeStatementBytes(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(view);
  } catch {
    text = new TextDecoder("windows-1252").decode(view);
  }
  return text.replace(/^\uFEFF/, "");
}

/** Mascara número de conta/cartão, mantendo só os 4 últimos dígitos. */
export function maskAccountNumber(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, "");
  if (digits.length <= 4) return `••••${digits}`;
  return `••••${digits.slice(-4)}`;
}
