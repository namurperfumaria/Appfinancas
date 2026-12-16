import type { ParsedTransaction } from "@/lib/domain/types";
import {
  ParseError,
  parseAmount,
  parseDate,
  type ParseOptions,
  type ParseResult,
  type StatementParser,
} from "./common";

/** Separa o texto em linhas/células respeitando aspas (inclusive quebras de linha dentro de aspas). */
export function tokenizeCsv(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      inQuotes = true;
      cell = "";
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => r.some((c) => c !== ""));
}

function countOutsideQuotes(line: string, ch: string): number {
  let n = 0;
  let q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (c === ch && !q) n++;
  }
  return n;
}

/** Detecta o separador (";", "," ou tab) pela contagem mais consistente nas primeiras linhas. */
export function detectSeparator(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  let best = ",";
  let bestScore = -1;
  for (const sep of [";", ",", "\t", "|"]) {
    const counts = lines.map((l) => countOutsideQuotes(l, sep)).filter((c) => c > 0);
    if (!counts.length) continue;
    const freq = new Map<number, number>();
    counts.forEach((c) => freq.set(c, (freq.get(c) ?? 0) + 1));
    const [mode, times] = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const score = times * 10 + mode;
    if (score > bestScore) {
      bestScore = score;
      best = sep;
    }
  }
  return best;
}

export function normalizeHeader(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Aliases por prioridade (o primeiro que existir vence).
const DATE_ALIASES = [
  "data lancamento", "data de lancamento", "data da transacao", "data transacao",
  "data de compra", "data compra", "data movimento", "data mov", "dt lancamento",
  "data", "date", "dt",
];
const DESC_ALIASES = [
  "lancamento", "historico", "titulo", "title", "descricao", "description",
  "detalhes", "estabelecimento", "memo", "descricao do lancamento",
];
const AMOUNT_ALIASES = ["valor em r", "valor rs", "valor r", "valor brl", "valor", "amount", "quantia", "valor da transacao"];
const CREDIT_ALIASES = ["credito r", "credito rs", "credito", "entrada r", "entrada", "entradas", "credit"];
const DEBIT_ALIASES = ["debito r", "debito rs", "debito", "saida r", "saida", "saidas", "debit"];
const TYPE_ALIASES = ["tipo lancamento", "tipo de lancamento", "tipo", "d c", "natureza"];
const ID_ALIASES = ["identificador", "id", "fitid", "id transacao"];

function findCol(headers: string[], aliases: string[], used: Set<number> = new Set()): number {
  for (const a of aliases) {
    const i = headers.findIndex((h, idx) => !used.has(idx) && h === a);
    if (i >= 0) return i;
  }
  return -1;
}

interface ColumnMap {
  date: number;
  desc: number[];
  amount: number;
  credit: number;
  debit: number;
  type: number;
  id: number;
}

function mapHeader(row: string[]): ColumnMap | null {
  const h = row.map(normalizeHeader);
  const date = findCol(h, DATE_ALIASES);
  if (date < 0) return null;
  const amount = findCol(h, AMOUNT_ALIASES);
  const credit = findCol(h, CREDIT_ALIASES);
  const debit = findCol(h, DEBIT_ALIASES);
  if (amount < 0 && credit < 0 && debit < 0) return null;
  const desc: number[] = [];
  h.forEach((col, i) => {
    if (DESC_ALIASES.includes(col) && i !== date) desc.push(i);
  });
  return { date, desc, amount, credit, debit, type: findCol(h, TYPE_ALIASES), id: findCol(h, ID_ALIASES) };
}

function detectProfile(headerNorm: string[], sep: string): { profile: string; creditCard: boolean } {
  const has = (s: string) => headerNorm.includes(s);
  if (has("date") && has("title") && has("amount")) return { profile: "nubank-cartao", creditCard: true };
  if (has("identificador") && has("valor")) return { profile: "nubank-conta", creditCard: false };
  if (has("final do cartao") || has("nome no cartao") || (has("parcela") && has("valor em r")))
    return { profile: "c6-cartao", creditCard: true };
  if (has("titulo") && (has("entrada r") || has("saida r"))) return { profile: "c6-conta", creditCard: false };
  if (has("historico") && has("descricao") && has("saldo")) return { profile: "inter", creditCard: false };
  if (has("docto") || has("dcto")) {
    return has("situacao") ? { profile: "santander", creditCard: false } : { profile: "bradesco", creditCard: false };
  }
  if (has("detalhes") && (has("tipo lancamento") || has("n documento"))) return { profile: "bb", creditCard: false };
  if (has("lancamento") && has("valor") && sep === ";") return { profile: "itau", creditCard: false };
  return { profile: "generico", creditCard: false };
}

function isBalanceOrTotal(desc: string): boolean {
  const compact = desc.replace(/\s+/g, "").toUpperCase();
  return /^(SALDO|SDO|TOTAL|SALDOANTERIOR|SALDODODIA)/.test(compact);
}

/** Inferência para CSV sem cabeçalho (ex.: exportação simples do Itaú: data;descrição;valor). */
function inferColumns(rows: string[][]): ColumnMap | null {
  const sample = rows.slice(0, 20);
  const width = Math.max(...sample.map((r) => r.length));
  const dateScore = Array(width).fill(0);
  const amountScore = Array(width).fill(0);
  const textLen = Array(width).fill(0);
  for (const r of sample) {
    r.forEach((c, i) => {
      if (parseDate(c)) dateScore[i]++;
      else if (parseAmount(c) !== null) amountScore[i]++;
      else textLen[i] += c.length;
    });
  }
  const date = dateScore.indexOf(Math.max(...dateScore));
  if (dateScore[date] < Math.ceil(sample.length / 2)) return null;
  const amountCols = amountScore
    .map((s, i) => ({ s, i }))
    .filter((x) => x.i !== date && x.s >= Math.ceil(sample.length / 2));
  if (!amountCols.length) return null;
  const desc = textLen.indexOf(Math.max(...textLen));
  // primeira coluna numérica após a data costuma ser o valor (a última costuma ser saldo)
  return { date, desc: [desc], amount: amountCols[0].i, credit: -1, debit: -1, type: -1, id: -1 };
}

export const csvParser: StatementParser = {
  format: "csv",
  parse(content: string, options: ParseOptions): ParseResult {
    const text = content.replace(/^\uFEFF/, "");
    if (!text.trim()) throw new ParseError("Arquivo CSV vazio.");
    const sep = detectSeparator(text);
    const rows = tokenizeCsv(text, sep);
    const warnings: string[] = [];

    let headerIdx = -1;
    let cols: ColumnMap | null = null;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      cols = mapHeader(rows[i]);
      if (cols) {
        headerIdx = i;
        break;
      }
    }
    let profile = "generico";
    let creditCard = false;
    if (cols) {
      const detected = detectProfile(rows[headerIdx].map(normalizeHeader), sep);
      profile = detected.profile;
      creditCard = detected.creditCard;
    } else {
      cols = inferColumns(rows);
      if (!cols) {
        throw new ParseError(
          "Não foi possível identificar as colunas de data e valor. Verifique se o arquivo é um extrato CSV.",
        );
      }
      profile = "sem-cabecalho";
      warnings.push("CSV sem cabeçalho reconhecido: colunas inferidas automaticamente.");
    }
    if (options.creditCard !== undefined) creditCard = options.creditCard;

    const transactions: ParsedTransaction[] = [];
    const dataRows = rows.slice(headerIdx + 1);
    dataRows.forEach((r, i) => {
      const lineNo = headerIdx + i + 2;
      const date = parseDate(r[cols!.date] ?? "");
      if (!date) return; // linhas de rodapé, saldo, títulos
      const description = cols!.desc
        .map((d) => (r[d] ?? "").trim())
        .filter((s, idx, arr) => s && arr.indexOf(s) === idx)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (isBalanceOrTotal(description)) return;

      let amount: number | null = null;
      if (cols!.amount >= 0 && (r[cols!.amount] ?? "").trim() !== "") {
        amount = parseAmount(r[cols!.amount]);
      } else {
        const c = cols!.credit >= 0 ? parseAmount(r[cols!.credit] ?? "") : null;
        const d = cols!.debit >= 0 ? parseAmount(r[cols!.debit] ?? "") : null;
        if (c !== null || d !== null) amount = Math.abs(c ?? 0) - Math.abs(d ?? 0);
      }
      if (amount === null) {
        warnings.push(`Linha ${lineNo} ignorada: valor inválido.`);
        return;
      }
      if (cols!.type >= 0) {
        const t = normalizeHeader(r[cols!.type] ?? "");
        if (/^(saida|debito|d)$/.test(t)) amount = -Math.abs(amount);
        else if (/^(entrada|credito|c)$/.test(t)) amount = Math.abs(amount);
      }
      if (creditCard) amount = -amount; // fatura: compra positiva = saída
      amount = Math.round(amount * 100) / 100;
      if (amount === 0) return;

      const fitId = cols!.id >= 0 ? (r[cols!.id] ?? "").trim() : "";
      transactions.push({
        date,
        description: description || "(sem descrição)",
        amount,
        accountId: options.accountId,
        ...(fitId ? { fitId } : {}),
      });
    });

    if (!transactions.length) warnings.push("Nenhum lançamento válido encontrado no CSV.");
    return { format: "csv", profile, transactions, warnings, account: { creditCard } };
  },
};
