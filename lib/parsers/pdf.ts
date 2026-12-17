import type { ParsedTransaction } from "@/lib/domain/types";
import { ParseError, type ParseOptions, type ParseResult } from "./common";

/**
 * Leitor de PDF de faturas de cartão e extratos bancários.
 *
 * O texto do PDF é extraído no navegador (ver `pdf-text.ts`, com pdfjs) e
 * chega aqui como linhas por página. O arquivo nunca sai do aparelho.
 *
 * Em vez de um layout por banco, usamos um leitor genérico de linhas, porque
 * quase todo banco brasileiro segue o mesmo desenho:
 *   [data] [descrição] [valor] [saldo opcional]
 * Datas aceitas no começo da linha: 12/11/2026, 12/11/26, 12/11, "12 NOV",
 * "12 NOV 2026", "12/nov". Linhas sem data herdam a última data (extratos que
 * agrupam lançamentos por dia). Linhas de saldo, total, limite e resumo são
 * ignoradas.
 *
 * Sinais:
 * - Fatura de cartão: valor sem sinal = compra (saída); valor negativo =
 *   pagamento ou estorno (entrada).
 * - Extrato: se o PDF traz sinais ("-150,00", "150,00 D"), eles valem. Se não
 *   traz, o sinal vem da variação da coluna de saldo; sem saldo, de palavras
 *   como RECEBIDO, SALARIO, DEPOSITO, ESTORNO (entrada) e o resto é saída.
 */

export interface PdfParseOptions extends ParseOptions {
  /** Data de referência para completar o ano de datas "12/11" (padrão: hoje). */
  today?: Date;
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEV: 2, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAI: 5, MAY: 5, JUN: 6, JUL: 7,
  AGO: 8, AUG: 8, SET: 9, SEP: 9, OUT: 10, OCT: 10, NOV: 11, DEZ: 12, DEC: 12,
};

const MONEY_RE = /^[-+~]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}[DC-]?$/i;

/** Linhas que nunca são lançamentos (comparadas sem acento, em maiúsculas). */
const SKIP_START = [
  /^SALDO\b/, /^S A L D O/, /^TOTAL\b/, /^SUBTOTAL\b/, /^LIMITE\b/, /^RESUMO\b/, /^VALOR TOTAL\b/,
  /^PAGAMENTO MINIMO\b/, /^VALOR MINIMO\b/, /^FATURA ANTERIOR\b/, /^VENCIMENTO\b/,
  /^DATA DE VENCIMENTO\b/, /^PROXIMA FATURA\b/, /^PROXIMO VENCIMENTO\b/, /^MELHOR DIA\b/,
  /^LANCAMENTOS FUTUROS\b/, /^PERIODO\b/, /^EMISSAO\b/, /^CET\b/, /^TAXA\b.*\bA\.?M\.?\b/,
  /^JUROS DO ROTATIVO\b.*%/, /^PAGAMENTO MINIMO/, /^ENCARGOS (FINANCEIROS )?(MAXIMOS|PREVISTOS)/,
  /^PARCELAMENTO DA FATURA\b.*(ENTRADA|OPCOES|ATE)/, /^DISPONIVEL\b/, /^SALDO/,
];
const SKIP_ANYWHERE = [
  /\bSALDO (DO DIA|ANTERIOR|FINAL|DISPONIVEL|EM CONTA|INICIAL|BLOQUEADO|TOTAL)\b/,
  /\bTOTAL DE (ENTRADAS|SAIDAS|COMPRAS|CREDITOS|DEBITOS|LANCAMENTOS)\b/,
  /\bTOTAL DA FATURA\b/, /\bTOTAL A PAGAR\b/, /\bLIMITE (TOTAL|DISPONIVEL|UTILIZADO)\b/,
  /\bSALDO\b$/, /\bRENDIMENTO (BRUTO|LIQUIDO) DO MES\b/,
];

/**
 * Palavras que dizem o sentido do lançamento quando o PDF não traz sinal.
 * Entrada vence saída quando as duas aparecem ("PAGAMENTO RECEBIDO", "ESTORNO DE COMPRA").
 */
export const INFLOW_WORDS =
  /\b(RECEBID[OA]S?|RECEBIMENTO|RECEB|RCBD|CRED(ITO)?S?|CR|ENTRADA|DEPOSITO|DEP|SALARIO|PROVENTOS?|ESTORNO|ESTORNADO|DEVOLUCAO|DEVOLVIDO|REEMBOLSO|RESSARCIMENTO|CASHBACK|RENDIMENTOS?|REND|JUROS RECEBIDOS|DIVIDENDOS?|RESGATE|PORTABILIDADE DE SALARIO)\b/;
export const OUTFLOW_WORDS =
  /\b(ENVIAD[OA]S?|ENVIO|EMITID[OA]|PAGAMENTO|PAGTO|PGTO|PAG|PAGO|COMPRA|COMPRAS|DEBITO|DEB|DB|SAQUE|TARIFA|TAR|ANUIDADE|APLICACAO|APLIC|BOLETO|SAIDA|IOF|JUROS|MULTA|ENCARGOS?)\b/;

/** Sentido pelas palavras: 1 entrada, -1 saída, 0 não dá para saber. */
export function directionFromWords(desc: string): 1 | -1 | 0 {
  if (INFLOW_WORDS.test(desc)) return 1;
  if (OUTFLOW_WORDS.test(desc)) return -1;
  return 0;
}

/** Títulos de seção que valem para os lançamentos abaixo deles. */
function sectionFromHeader(desc: string): 1 | -1 | 0 {
  if (/^(TOTAL DE )?(ENTRADAS|CREDITOS|RECEBIMENTOS|DINHEIRO QUE ENTROU|VALORES RECEBIDOS)\b/.test(desc)) return 1;
  if (/^(TOTAL DE )?(SAIDAS|DEBITOS|DINHEIRO QUE SAIU|VALORES ENVIADOS)\b/.test(desc)) return -1;
  return 0;
}

const BANKS: [RegExp, string][] = [
  [/\bNU PAGAMENTOS\b|\bNUBANK\b/, "nubank"],
  [/\bITAU\b/, "itau"],
  [/\bBRADESCO\b/, "bradesco"],
  [/\bSANTANDER\b/, "santander"],
  [/\bBANCO DO BRASIL\b|\bOUROCARD\b/, "bb"],
  [/\bCAIXA ECONOMICA\b/, "caixa"],
  [/\bBANCO INTER\b|\bINTER&CO\b/, "inter"],
  [/\bC6 ?BANK\b|\bBANCO C6\b/, "c6"],
  [/\bMERCADO PAGO\b/, "mercadopago"],
  [/\bPICPAY\b/, "picpay"],
  [/\bBTG\b/, "btg"],
  [/\bXP INVESTIMENTOS\b|\bBANCO XP\b/, "xp"],
  [/\bSICOOB\b/, "sicoob"],
  [/\bSICREDI\b/, "sicredi"],
];

/** Maiúsculas sem acento e com o sinal de menos unicode trocado por "-". */
export function canonicalLine(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

interface DateHit {
  day: number;
  month: number;
  year?: number;
  consumed: number;
}

function validDay(d: number, m: number): boolean {
  return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

/** Lê uma data no começo da lista de tokens. */
function readDate(tokens: string[], i: number): DateHit | null {
  const t = tokens[i];
  if (!t) return null;
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
  if (m) {
    const day = +m[1];
    const month = +m[2];
    if (!validDay(day, month)) return null;
    const year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined;
    return { day, month, year, consumed: 1 };
  }
  m = t.match(/^(\d{1,2})[/.-]?([A-Z]{3})(?:[/.-](\d{2}|\d{4}))?$/);
  if (m && MONTHS[m[2]]) {
    const day = +m[1];
    if (day < 1 || day > 31) return null;
    const year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined;
    return { day, month: MONTHS[m[2]], year, consumed: 1 };
  }
  m = t.match(/^(\d{1,2})$/);
  if (m) {
    const mon = tokens[i + 1]?.replace(/\.$/, "");
    if (mon && MONTHS[mon.slice(0, 3)] && /^[A-Z]{3,9}$/.test(mon)) {
      const day = +m[1];
      if (day < 1 || day > 31) return null;
      const y = tokens[i + 2];
      if (y && /^\d{4}$/.test(y)) return { day, month: MONTHS[mon.slice(0, 3)], year: +y, consumed: 3 };
      return { day, month: MONTHS[mon.slice(0, 3)], consumed: 2 };
    }
  }
  return null;
}

const pad = (n: number) => String(n).padStart(2, "0");

function iso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Maior data completa (com ano) do documento: costuma ser o vencimento ou a emissão. */
function referenceDate(lines: string[], today: Date): Date {
  let best: Date | null = null;
  const re = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b|\b(\d{1,2}) ([A-Z]{3}) (\d{4})\b/g;
  for (const line of lines) {
    for (const m of line.matchAll(re)) {
      const d = m[1] ? +m[1] : +m[4];
      const mo = m[1] ? +m[2] : MONTHS[m[5]];
      const y = m[1] ? +m[3] : +m[6];
      if (!mo || y < 2000 || y > 2100) continue;
      const s = iso(y, mo, d);
      if (!s) continue;
      const dt = new Date(`${s}T12:00:00Z`);
      if (dt.getTime() > today.getTime() + 120 * 864e5) continue; // ignora datas muito no futuro
      if (!best || dt > best) best = dt;
    }
  }
  return best ?? today;
}

function resolveYear(hit: DateHit, ref: Date): string | null {
  if (hit.year) return iso(hit.year, hit.month, hit.day);
  let y = ref.getUTCFullYear();
  let s = iso(y, hit.month, hit.day);
  // data depois da referência (mais de 45 dias) é do ano anterior: ex. compra de dezembro em fatura de janeiro
  if (s && new Date(`${s}T12:00:00Z`).getTime() > ref.getTime() + 45 * 864e5) {
    y -= 1;
    s = iso(y, hit.month, hit.day);
  }
  return s;
}

interface MoneyToken {
  value: number;
  /** "forte": -100,00 / 100,00 D / −R$ 100. "fraco": menos solto ("- 100,00"), pode ser só um separador. */
  sign: "forte" | "fraco" | "nenhum";
}

function readMoney(token: string): MoneyToken | null {
  if (!MONEY_RE.test(token)) return null;
  let s = token;
  let negative = false;
  let sign: MoneyToken["sign"] = "nenhum";
  if (/[DC]$/i.test(s)) {
    negative = /D$/i.test(s);
    sign = "forte";
    s = s.slice(0, -1);
  } else if (s.endsWith("-")) {
    negative = true;
    sign = "forte";
    s = s.slice(0, -1);
  }
  if (s.startsWith("-")) {
    negative = !negative;
    sign = "forte";
    s = s.slice(1);
  } else if (s.startsWith("~")) {
    negative = !negative;
    if (sign === "nenhum") sign = "fraco";
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    sign = "forte";
    s = s.slice(1);
  }
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  return { value: negative ? -n : n, sign };
}

/**
 * Junta "R$", sinais e D/C soltos aos números: "−R$ 1.234,56" → "-1.234,56", "100,00 (+)" → "100,00C".
 * Um menos separado por espaço ("FULANO - 100,00") vira "~": sinal fraco, que pode ser só um traço.
 */
export function tokenize(line: string): string[] {
  const s = line
    .replace(/(\d,\d{2})\s*\(\+\)/g, "$1C")
    .replace(/(\d,\d{2})\s*\(-\)/g, "$1D")
    .replace(/-\s+R\$\s*/g, "~")
    .replace(/\+\s*R\$\s*/g, "+")
    .replace(/-R\$\s*/g, "-")
    .replace(/R\$\s*([-+])\s*/g, "$1")
    .replace(/R\$\s*/g, "")
    .replace(/(^|\s)-\s+(?=\d)/g, "$1~")
    .replace(/(^|\s)\+\s+(?=\d)/g, "$1+")
    .replace(/(\d,\d{2})\s+([DC])(?=\s|$)/g, "$1$2")
    .replace(/(\d,\d{2})\s+\+(?=\s|$)/g, "$1C")
    .replace(/(\d,\d{2})\s+-(?=\s|$)/g, "$1-");
  return s.split(" ").filter(Boolean);
}

function cleanDescription(tokens: string[], creditCard = false): string {
  const out = tokens.filter((t, i) => {
    if (/^[•*.]{2,}\d{0,4}$/.test(t)) return false; // •••• 1234 (final do cartão)
    if (/^[•*]+$/.test(t)) return false;
    if (/^\d{4}$/.test(t) && i > 0 && /^[•*.]+$/.test(tokens[i - 1])) return false;
    return true;
  });
  // remove datas, horários e números de documento do fim da descrição (mas mantém "PARCELA 2/10")
  while (out.length > 1) {
    const last = out[out.length - 1];
    const prev = out[out.length - 2];
    if (/^\d{1,2}\/\d{1,2}$/.test(last) && /^(PARCELA|PARC\.?|PCL)$/.test(prev)) break;
    // na fatura, "05/07" no fim da descrição é parcela (5 de 7), não data
    const parc = last.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (creditCard && parc && +parc[1] >= 1 && +parc[1] <= +parc[2] && +parc[2] > 1) {
      out.splice(-1, 1, "PARC", last);
      break;
    }
    if (/^[A-Z]{3}$/.test(last) && MONTHS[last] && /^\d{1,2}$/.test(prev)) {
      out.splice(-2, 2); // "05 NOV"
      continue;
    }
    if (/^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$/.test(last) || /^\d{1,2}:\d{2}(:\d{2})?$/.test(last) || /^\d{5,}$/.test(last) || /^[-–|]$/.test(last)) {
      out.pop();
    } else break;
  }
  return out.join(" ").replace(/^[-–|]\s*/, "").trim();
}

function shouldSkip(desc: string): boolean {
  return SKIP_START.some((re) => re.test(desc)) || SKIP_ANYWHERE.some((re) => re.test(desc));
}

interface Candidate {
  date: string;
  description: string;
  amount: number;
  sign: MoneyToken["sign"];
  /** Sentido pela seção do PDF (ENTRADAS/SAÍDAS), quando há. */
  section: 1 | -1 | 0;
  balance?: number;
  /** Linha de saldo (não é lançamento). */
  balanceOnly?: boolean;
}

export function detectPdfBank(text: string): string | undefined {
  return BANKS.find(([re]) => re.test(text))?.[1];
}

const CARD_MARKERS = /\b(TOTAL DA FATURA|TOTAL A PAGAR|PAGAMENTO MINIMO|VALOR MINIMO|LIMITE DE CREDITO|LIMITE TOTAL|LIMITE DISPONIVEL|FATURA ANTERIOR|MELHOR DIA DE COMPRA|RESUMO DA FATURA|ENCARGOS DO ROTATIVO)\b/g;
const ACCOUNT_MARKERS = /\b(EXTRATO|SALDO ANTERIOR|SALDO INICIAL|SALDO FINAL|SALDO DO DIA|SALDO EM CONTA|SALDO DISPONIVEL|TOTAL DE ENTRADAS|TOTAL DE SAIDAS|PIX RECEBIDO|TRANSFERENCIA RECEBIDA|TED RECEBIDA|AGENCIA)\b/g;

/**
 * Fatura de cartão ou extrato? Conta marcas de cada tipo. Um extrato de conta costuma citar
 * "pagamento de fatura" e "cartão", então só essas palavras não bastam.
 */
export function statementKind(text: string): "fatura" | "extrato" | "incerto" {
  const card = new Set(text.match(CARD_MARKERS) ?? []).size + (/\bVENCIMENTO\b/.test(text) && /\bFATURA\b/.test(text) ? 1 : 0);
  const account = new Set(text.match(ACCOUNT_MARKERS) ?? []).size;
  if (card >= 2 && card > account) return "fatura";
  if (account >= 1 && account >= card) return "extrato";
  return "incerto";
}

export function looksLikeCreditCardStatement(text: string): boolean {
  return statementKind(text) === "fatura";
}

const DATE_START_RE = /^(\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?|\d{1,2}[/.-]?[A-Z]{3})$/;

/**
 * Faturas em duas colunas (Santander, BB, alguns Itaú): o PDF põe dois lançamentos na mesma
 * altura, e a linha vira "22/07 LOJA A 05/07 99,99 15/11 LOJA B 36,41". Quebra a linha onde,
 * logo depois de um valor, começa uma nova data.
 */
export function splitColumns(line: string): string[] {
  const tokens = tokenize(line);
  const out: string[][] = [];
  let cur: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    cur.push(t);
    if (!MONEY_RE.test(t)) continue;
    // depois do valor: até 2 números curtos (coluna US$, número de página) e então uma data
    let j = i + 1;
    while (j < tokens.length && j - i <= 2 && /^\d{1,3}$/.test(tokens[j])) j++;
    const next = tokens[j];
    const after = tokens[j + 1];
    if (next && DATE_START_RE.test(next) && after && /[A-Z]{2,}/.test(after) && cur.some((x) => DATE_START_RE.test(x))) {
      out.push(cur);
      cur = [];
      i = j - 1;
    }
  }
  if (cur.length) out.push(cur);
  if (out.length < 2) return [line];
  return out.map((parts) => parts.join(" ").replace(/~/g, "- "));
}

/**
 * Converte as linhas de texto de um PDF (uma lista por página) em lançamentos.
 * Função pura: é o coração do leitor e é testada sem PDF real.
 */
export function parsePdfLines(pages: string[][], options: PdfParseOptions): ParseResult {
  const lines = pages.flat().map(canonicalLine).filter(Boolean).flatMap(splitColumns);
  const fullText = lines.join("\n");
  if (lines.length === 0 || !/\d/.test(fullText)) {
    throw new ParseError(
      "Não achei texto neste PDF. Parece ser uma imagem ou foto escaneada. Baixe o PDF original no app ou site do banco.",
    );
  }
  const today = options.today ?? new Date();
  const ref = referenceDate(lines, today);
  const kind = statementKind(fullText);
  const warnings: string[] = [];
  let creditCard = options.creditCard ?? kind === "fatura";
  if (options.creditCard && kind === "extrato") {
    creditCard = false;
    warnings.push("Este PDF parece extrato de conta, não fatura de cartão. Li como extrato: entradas como entrada e saídas como saída.");
  } else if (options.creditCard === false && kind === "fatura") {
    warnings.push("Este PDF parece fatura de cartão, mas a conta escolhida não é cartão. Confira se as compras entraram como saída.");
  }
  const bank = detectPdfBank(fullText);

  const candidates: Candidate[] = [];
  let currentDate: string | null = null;
  let section: 1 | -1 | 0 = 0;

  for (const line of lines) {
    const tokens = tokenize(line);
    if (tokens.length < 2) {
      const only = readDate(tokens, 0);
      if (only) currentDate = resolveYear(only, ref) ?? currentDate;
      continue;
    }

    let i = 0;
    let date: string | null = null;
    const d1 = readDate(tokens, 0);
    if (d1) {
      date = resolveYear(d1, ref);
      i = d1.consumed;
      // segunda data logo em seguida (data do lançamento + data contábil)
      const d2 = readDate(tokens, i);
      if (d2) i += d2.consumed;
    }

    // valores do fim da linha: [valor] ou [valor] [saldo]
    const money: MoneyToken[] = [];
    let end = tokens.length;
    while (end > i && money.length < 2) {
      const m = readMoney(tokens[end - 1]);
      if (!m) break;
      money.unshift(m);
      end -= 1;
    }

    if (date) {
      if (date !== currentDate) section = 0; // novo dia: a seção anterior não vale mais
      currentDate = date;
    }
    const head = cleanDescription(tokens.slice(i, money.length ? end : tokens.length), creditCard);
    const sec = sectionFromHeader(head);
    if (sec) section = sec;
    if (!money.length) continue;

    const description = head;
    if (!description || !/[A-Z]{2,}/.test(description)) continue;
    if (shouldSkip(description)) {
      // linha de saldo: guarda o valor para deduzir o sinal dos próximos lançamentos
      if (/\bSALDO\b/.test(description) && money.length === 1) {
        candidates.push({ date: date ?? currentDate ?? "", description, amount: 0, sign: "nenhum", section: 0, balance: money[0].value, balanceOnly: true });
      }
      continue;
    }

    const useDate = date ?? (creditCard ? null : currentDate);
    if (!useDate) continue;

    const [value, balance] = money;
    candidates.push({
      date: useDate,
      description,
      amount: value.value,
      sign: value.sign,
      section,
      balance: balance?.value,
    });
  }

  if (!candidates.some((c) => !c.balanceOnly)) {
    throw new ParseError(
      "Não reconheci lançamentos neste PDF. Se o banco oferecer, exporte em OFX ou CSV. Se não, me envie um exemplo (sem dados pessoais) para eu ensinar o app a ler esse modelo.",
    );
  }

  const real = candidates.filter((c) => !c.balanceOnly);
  // o PDF marca as saídas com sinal forte? então valor sem sinal é entrada
  const fileHasStrongNegatives = real.some((c) => c.sign === "forte" && c.amount < 0);
  const transactions: ParsedTransaction[] = [];
  let prevBalance: number | undefined;
  let guessed = 0;

  for (const c of candidates) {
    if (c.balanceOnly) {
      prevBalance = c.balance;
      continue;
    }
    const abs = Math.abs(c.amount);
    const words = directionFromWords(c.description);
    let amount: number;

    if (creditCard) {
      // fatura: valor sem sinal = compra (saída); negativo = pagamento/estorno (entrada)
      if (c.sign === "forte") amount = -c.amount;
      else if (c.sign === "fraco") amount = words === -1 ? -abs : abs;
      else amount = words === 1 || /^(PAGAMENTO|PAGTO|PGTO)\b/.test(c.description) ? abs : -abs;
    } else {
      const byBalance =
        c.balance !== undefined && prevBalance !== undefined
          ? Math.abs(prevBalance + abs - c.balance) < 0.015
            ? 1
            : Math.abs(prevBalance - abs - c.balance) < 0.015
              ? -1
              : 0
          : 0;
      if (byBalance) amount = byBalance * abs; // a coluna de saldo não mente
      else if (c.sign === "forte") amount = c.amount;
      else if (c.section) amount = c.section * abs;
      else if (c.sign === "fraco") amount = words === 1 ? abs : c.amount; // "FULANO - 100,00": o traço pode ser só separador
      else if (words) amount = words * abs;
      else if (fileHasStrongNegatives) amount = abs; // o banco põe sinal nas saídas; sem sinal = entrada
      else {
        amount = -abs;
        guessed += 1;
      }
    }
    if (c.balance !== undefined) prevBalance = c.balance;
    if (amount === 0) continue;
    // pagamento da fatura anterior: deixa claro para a categorização (não é receita)
    const description = creditCard && amount > 0 && /^(PAGAMENTO|PAGTO|PGTO)\b/.test(c.description) && !/\bESTORNO\b/.test(c.description)
      ? "PAGAMENTO DE FATURA"
      : c.description;
    transactions.push({ date: c.date, description, amount: Math.round(amount * 100) / 100, accountId: options.accountId });
  }

  if (guessed > 0) {
    warnings.push(`Em ${guessed} lançamento(s) o PDF não mostra se é entrada ou saída; considerei saída. Confira na revisão.`);
  }

  const profile = `pdf${bank ? `-${bank}` : ""}-${creditCard ? "fatura" : "extrato"}`;
  return { format: "pdf", profile, transactions, warnings, account: { creditCard } };
}
