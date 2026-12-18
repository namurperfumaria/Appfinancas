import { addMonths, todayISO, type ManualKind } from "@/lib/services/manual";

/**
 * Entende a mensagem que o cliente manda no WhatsApp. Puro, sem rede.
 *
 * Exemplos que funcionam:
 *   "mercado 45,90"            "gastei 32 no uber ontem"     "almoço 28,50 dia 15"
 *   "geladeira 1200 em 10x"    "tênis 10x de 59,90"          "aluguel 1800 fixo"
 *   "recebi 3500 salário"      "+ 200 freela"                "farmácia 37 no cartão nubank"
 * Comandos: AJUDA, RESUMO, DESFAZER, VINCULAR 123456.
 * Várias linhas = vários lançamentos (até 10).
 */

export type ParsedCommand =
  | { type: "ajuda" }
  | { type: "resumo" }
  | { type: "desfazer" }
  | { type: "vincular"; codigo: string };

export interface ParsedEntry {
  type: "lancamento";
  kind: ManualKind;
  amount: number;
  description: string;
  date: string;
  installments: number;
  repeatMonths: number;
  /** Texto que indica a conta/cartão ("nubank", "cartão"), para escolher entre as contas do cliente. */
  accountHint?: { cartao: boolean; texto: string };
}

export interface ParseError {
  type: "erro";
  linha: string;
  motivo: "sem_valor" | "sem_descricao" | "valor_invalido";
}

export type ParsedLine = ParsedEntry | ParseError;

export type ParsedMessage = ParsedCommand | { type: "lancamentos"; itens: ParsedLine[] } | { type: "vazio" };

export const MAX_LINHAS = 10;
const FIXO_MESES = 12;

export interface AccountRef {
  id: string;
  nome: string;
  tipo: string;
}

/** minúsculas, sem acento. */
export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const pad = (n: number) => String(n).padStart(2, "0");

/** "1.234,56" → 1234.56 ; "45.90" → 45.9 ; "1200" → 1200. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

function isoFromParts(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > last) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const STOP_INICIO = new Set(["no", "na", "nos", "nas", "em", "de", "do", "da", "dos", "das", "com", "um", "uma", "o", "a", "os", "as", "pra", "pro", "para", "por", "e", "foi", "r$", "reais", "real"]);
const VERBOS = new Set(["gastei", "paguei", "comprei", "gasto", "gastos", "despesa", "compra", "recebi", "ganhei", "entrou", "caiu", "entrada", "recebimento", "vendi", "receita", "lancar", "lanca", "lance", "anota", "anotar", "registra", "registrar"]);
const MOEDA = new Set(["reais", "real", "conto", "contos", "pila", "pilas", "r$", "rs"]);
const ENTRADA = /\b(recebi|ganhei|entrou|caiu|entrada|recebimento|vendi|salario|13o|decimo terceiro|comissao|bonus|aluguel recebido|pix recebido|freela|reembolso|rendimento|dividendos?|pro-?labore)\b/;
const SAIDA_FORTE = /\b(gastei|paguei|comprei)\b/;

function cleanDescription(words: string[]): string {
  const w = words.filter((x) => x && !VERBOS.has(fold(x)) && !MOEDA.has(fold(x)));
  while (w.length && STOP_INICIO.has(fold(w[0]))) w.shift();
  while (w.length && STOP_INICIO.has(fold(w[w.length - 1]))) w.pop();
  const s = w.join(" ").replace(/\s+/g, " ").replace(/^[\s,.;:\-–]+|[\s,.;:\-–]+$/g, "").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/** Entende uma linha de lançamento. */
export function parseEntryLine(line: string, accounts: AccountRef[] = [], now = new Date()): ParsedLine {
  const original = line.trim();
  const today = todayISO(now);
  const [ty, tm] = today.split("-").map(Number);
  let s = ` ${original.normalize("NFC").replace(/[\u00a0]/g, " ")} `;
  let f = fold(s);

  // Remove um trecho de s (mantendo f alinhado: fold preserva o tamanho de letras latinas comuns)
  const cut = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(f);
    if (!m) return null;
    s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length);
    f = f.slice(0, m.index) + " " + f.slice(m.index + m[0].length);
    return m;
  };

  // sentido
  let kind: ManualKind = "saida";
  const trimmed = original.trimStart();
  if (trimmed.startsWith("+")) {
    kind = "entrada";
    cut(/^\s*\+/);
  } else if (trimmed.startsWith("-")) {
    cut(/^\s*-/);
  } else if (/^\s*receita\b/.test(f) || (ENTRADA.test(f) && !SAIDA_FORTE.test(f))) {
    kind = "entrada";
  }

  // data
  let date = today;
  let m: RegExpExecArray | null;
  if ((m = cut(/\banteontem\b/))) date = addDays(today, -2);
  else if ((m = cut(/\bontem\b/))) date = addDays(today, -1);
  else if ((m = cut(/\bhoje\b/))) date = today;
  else if ((m = cut(/\b(?:em|no dia|dia)?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ty;
    let iso = isoFromParts(y, mo, d);
    // sem ano e mais de um mês no futuro: é do ano passado (ex.: "28/12" mandado em janeiro)
    if (iso && !m[3] && iso > addMonths(today, 1)) iso = isoFromParts((y = ty - 1), mo, d);
    if (iso) date = iso;
  } else if ((m = cut(/\b(?:no )?dia (\d{1,2})\b/))) {
    const iso = isoFromParts(ty, tm, Number(m[1]));
    if (iso) date = iso;
  }

  // gasto fixo
  let repeatMonths = 1;
  if (cut(/\b(gasto fixo|fixo|fixa|todo mes|todos os meses|mensal|mensalmente|por mes|ao mes)\b/)) repeatMonths = FIXO_MESES;

  // parcelas: "10x de 59,90" (valor da parcela) ou "em 10x" / "10 vezes" / "10 parcelas" (valor total)
  let installments = 1;
  let perInstallment: number | null = null;
  if ((m = cut(/\b(?:em |parcelad[oa] em )?(\d{1,2})\s*x\s*de\s*(?:r\$\s*)?(\d[\d.,]*\d|\d)/))) {
    installments = Number(m[1]);
    perInstallment = parseAmount(m[2]);
  } else if ((m = cut(/\b(?:em |parcelad[oa] em )?(\d{1,2})\s*(?:x|vezes|parcelas)\b/))) {
    installments = Number(m[1]);
  }
  cut(/\bparcelad[oa]\b/);
  cut(/\ba vista\b/);
  if (installments > 1) repeatMonths = 1;

  // conta / cartão (antes de achar o valor, para "nubank 2" não virar problema raro)
  let accountHint: ParsedEntry["accountHint"];
  const cartao = /\b(cartao|credito)\b/.test(f);
  const acc = [...accounts]
    .filter((a) => fold(a.nome).trim().length >= 3)
    .sort((a, b) => b.nome.length - a.nome.length)
    .find((a) => new RegExp(`\\b${escapeRe(fold(a.nome).trim())}\\b`).test(f));
  if (acc) {
    accountHint = { cartao, texto: fold(acc.nome).trim() };
    cut(new RegExp(`\\b(?:(?:no|na|pelo|pela)\\s+)?(?:(?:cartao|conta)\\s+(?:de credito\\s+|do\\s+|da\\s+)?)?${escapeRe(fold(acc.nome).trim())}\\b`));
  } else if (cartao) {
    accountHint = { cartao: true, texto: "" };
  }
  cut(/\b(?:(?:no|na|pelo|pela)\s+)?(?:cartao(?: de credito)?|credito|debito|pix|dinheiro|especie)\b/);

  // valor
  let amount: number | null = null;
  if (perInstallment !== null) {
    amount = Math.round(perInstallment * installments * 100) / 100;
  } else {
    const milRe = /(?:r\$\s*)?(\d+(?:[.,]\d+)?)\s*mil\b/;
    const brlRe = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+\.\d{1,2}|\d+(?:[.,]\d{1,2})?)(?![\d/])/;
    // ditado da Siri: "45 reais e 90 centavos", "45 reais e 90", "45 e 90"
    const ditadoRe = /(?:r\$\s*)?(\d+)\s*(?:(?:reais|real)\s*e\s*(\d{1,2})(?:\s*centavos?)?|e\s*(\d{1,2})\s*centavos?|e\s+(\d{2}))\b/;
    if ((m = cut(ditadoRe))) {
      const cents = Number(m[2] ?? m[3] ?? m[4]);
      amount = Number(m[1]) + cents / 100;
      amount = Math.round(amount * 100) / 100;
    } else if ((m = cut(milRe))) {
      const v = parseAmount(m[1]) ?? Number(m[1].replace(",", "."));
      amount = Number.isFinite(v) ? Math.round(v * 1000 * 100) / 100 : null;
    } else if ((m = cut(brlRe))) {
      amount = parseAmount(m[1]);
      if (amount === null) return { type: "erro", linha: original, motivo: "valor_invalido" };
    }
  }
  if (amount === null) return { type: "erro", linha: original, motivo: "sem_valor" };
  if (!(amount > 0) || amount > 10_000_000) return { type: "erro", linha: original, motivo: "valor_invalido" };

  const description = cleanDescription(s.split(/\s+/));
  if (!description) return { type: "erro", linha: original, motivo: "sem_descricao" };

  return { type: "lancamento", kind, amount, description, date, installments, repeatMonths, accountHint };
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Escolhe a conta do lançamento: nome citado > primeiro cartão (se falou crédito/cartão) > nenhuma (o banco usa a conta corrente). */
export function pickAccount(hint: ParsedEntry["accountHint"], accounts: AccountRef[]): AccountRef | undefined {
  if (!hint) return undefined;
  if (hint.texto) {
    const byName = accounts.filter((a) => fold(a.nome).trim() === hint.texto);
    if (hint.cartao) return byName.find((a) => a.tipo === "cartao") ?? byName[0];
    return byName[0];
  }
  if (hint.cartao) {
    const cards = accounts.filter((a) => a.tipo === "cartao");
    return cards[0]; // "no crédito" sem nome: o primeiro cartão cadastrado
  }
  return undefined;
}

/** Entende a mensagem inteira. */
export function parseMessage(text: string, accounts: AccountRef[] = [], now = new Date()): ParsedMessage {
  const body = (text ?? "").trim();
  if (!body) return { type: "vazio" };
  const f = fold(body).replace(/[!?.]+$/g, "").trim();

  const vinc = /^(?:vincular|vincula|codigo|cod)\s*:?\s*(\d{6})$/.exec(f) ?? /^(\d{6})$/.exec(f);
  if (vinc) return { type: "vincular", codigo: vinc[1] };
  if (/^(ajuda|menu|help|oi|ola|bom dia|boa tarde|boa noite|comandos|como funciona|\?)$/.test(f)) return { type: "ajuda" };
  if (/^(desfazer|desfaz|apagar|apaga|cancelar|cancela|errei|apagar ultimo|desfazer ultimo)$/.test(f)) return { type: "desfazer" };
  if (/^(resumo|saldo|extrato|resumo do mes|quanto gastei|como estou|relatorio)$/.test(f)) return { type: "resumo" };

  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, MAX_LINHAS);
  return { type: "lancamentos", itens: lines.map((l) => parseEntryLine(l, accounts, now)) };
}
