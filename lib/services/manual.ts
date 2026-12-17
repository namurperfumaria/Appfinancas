import type { Transaction } from "@/lib/domain/types";
import { categorize, getSubcategoria, normalizeDescription, ruleFromCorrection, FALLBACK_CATEGORY } from "@/lib/categorization";
import { getRepositories, type Repositories } from "@/lib/repositories";
import { newId } from "@/lib/id";

/**
 * Lançamento manual: o cliente digita cada gasto ou entrada, sem importar arquivo.
 *
 * - Parcelado (cartão): gera uma parcela por mês, "(1/10)", "(2/10)"...; centavos que sobram na 1ª.
 * - Gasto fixo: repete o mesmo valor por N meses (aluguel, escola, academia).
 * Os lançamentos de uma mesma compra/gasto fixo compartilham `importId` (id da série), o que
 * permite editar ou excluir "só este", "este e os próximos" ou "todos".
 */

export type ManualKind = "saida" | "entrada";

export interface ManualEntryInput {
  kind: ManualKind;
  /** Valor positivo digitado (total da compra quando parcelada). */
  amount: number;
  description: string;
  /** Data AAAA-MM-DD. */
  date: string;
  accountId: string;
  /** Categoria escolhida; sem ela, usa a sugestão automática. */
  categoryId?: string;
  /** 1 = à vista. */
  installments?: number;
  /** Repetir todo mês por N meses (1 = não repete). */
  repeatMonths?: number;
  /** Lembrar a categoria para as próximas vezes com essa descrição. */
  rememberCategory?: boolean;
}

export const MAX_INSTALLMENTS = 48;
export const MAX_REPEAT_MONTHS = 36;

const pad = (n: number) => String(n).padStart(2, "0");

/** Soma meses mantendo o dia (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}

/** Hoje no fuso de São Paulo, AAAA-MM-DD. */
export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Sugere a categoria para o que o cliente digitou (usa as regras do app e as dele). */
export function suggestCategory(description: string, kind: ManualKind, ctx: Parameters<typeof categorize>[1] = {}) {
  const amount = kind === "saida" ? -1 : 1;
  const c = categorize({ description: description || "-", amount }, ctx);
  const tipo = getSubcategoria(c.categoryId).tipo;
  // no lançamento manual, uma saída é gasto de verdade: não sugerir "transferência" (ficaria fora das despesas)
  if (kind === "saida" && tipo === "transferencia") return { ...c, categoryId: FALLBACK_CATEGORY, source: "fallback" as const };
  if (kind === "entrada" && tipo === "despesa" && c.source !== "regra") return { ...c, categoryId: "receitas.outras", source: "heuristica" as const };
  return c;
}

function validate(input: ManualEntryInput) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Informe um valor maior que zero.");
  if (input.amount > 10_000_000) throw new Error("Valor alto demais. Confira o número digitado.");
  if (!input.description.trim()) throw new Error("Escreva uma descrição (ex.: Mercado, Aluguel, Salário).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error("Data inválida.");
  if (!input.accountId) throw new Error("Escolha a conta ou cartão.");
  const n = input.installments ?? 1;
  const r = input.repeatMonths ?? 1;
  if (!Number.isInteger(n) || n < 1 || n > MAX_INSTALLMENTS) throw new Error(`Parcelas: de 1 a ${MAX_INSTALLMENTS}.`);
  if (!Number.isInteger(r) || r < 1 || r > MAX_REPEAT_MONTHS) throw new Error(`Repetição: de 1 a ${MAX_REPEAT_MONTHS} meses.`);
  if (n > 1 && r > 1) throw new Error("Escolha parcelado ou gasto fixo, não os dois.");
}

/** Monta os lançamentos (puro, sem gravar). */
export function buildManualEntries(
  input: ManualEntryInput,
  ctx: Parameters<typeof categorize>[1] = {},
  now = new Date().toISOString(),
): Transaction[] {
  validate(input);
  const description = input.description.trim().replace(/\s+/g, " ");
  const sign = input.kind === "saida" ? -1 : 1;
  const installments = input.installments ?? 1;
  const repeat = input.repeatMonths ?? 1;
  const count = Math.max(installments, repeat);
  const seriesId = newId();

  const suggestion = suggestCategory(description, input.kind, ctx);
  const categoryId = input.categoryId || suggestion.categoryId;
  const categorySource = input.categoryId && input.categoryId !== suggestion.categoryId ? "manual" : suggestion.source;

  // parcelas: divide em centavos; a diferença fica na 1ª parcela
  const totalCents = Math.round(input.amount * 100);
  const baseCents = Math.floor(totalCents / installments);
  const firstCents = totalCents - baseCents * (installments - 1);

  const out: Transaction[] = [];
  for (let i = 0; i < count; i++) {
    const cents = installments > 1 ? (i === 0 ? firstCents : baseCents) : totalCents;
    const desc = installments > 1 ? `${description} (${i + 1}/${installments})` : description;
    const id = newId();
    const date = addMonths(input.date, i);
    out.push({
      id,
      date,
      description: desc,
      amount: (sign * cents) / 100,
      accountId: input.accountId,
      normalizedDescription: normalizeDescription(desc),
      merchantKey: suggestion.merchantKey,
      merchant: description, // mostra o que o cliente digitou, com acentos
      categoryId,
      categorySource,
      dedupKey: `${input.accountId}|manual|${id}`,
      importId: count > 1 ? seriesId : undefined,
      createdAt: now,
      recurring: repeat > 1 ? true : undefined,
    });
  }
  return out;
}

/** Grava um lançamento manual (ou a série de parcelas / meses). */
export async function addManualEntry(input: ManualEntryInput, repos: Repositories = getRepositories()): Promise<Transaction[]> {
  const [userRules, settings] = await Promise.all([repos.rules.list(), repos.settings.get()]);
  const txs = buildManualEntries(input, { userRules, holderName: settings.holderName });
  await repos.transactions.addMany(txs);
  if (input.rememberCategory && input.categoryId) {
    await repos.rules.upsert(ruleFromCorrection(txs[0], input.categoryId));
  }
  return txs;
}

export type SeriesScope = "one" | "next" | "all";

function inScope(t: Transaction, ref: Transaction, scope: SeriesScope): boolean {
  if (t.id === ref.id) return true;
  if (scope === "one" || !ref.importId || t.importId !== ref.importId) return false;
  return scope === "all" || t.date >= ref.date;
}

export interface ManualEdit {
  description?: string;
  /** Valor positivo; o sentido continua o do lançamento, a não ser que `kind` mude. */
  amount?: number;
  kind?: ManualKind;
  date?: string;
  categoryId?: string;
  accountId?: string;
}

/**
 * Edita um lançamento. Com escopo "next"/"all", valor, descrição, categoria e conta
 * valem para a série; a data só muda no lançamento escolhido.
 */
export async function editEntry(id: string, edit: ManualEdit, scope: SeriesScope = "one", repos: Repositories = getRepositories()): Promise<number> {
  const ref = await repos.transactions.get(id);
  if (!ref) throw new Error("Lançamento não encontrado.");
  if (edit.amount !== undefined && (!Number.isFinite(edit.amount) || edit.amount <= 0)) throw new Error("Informe um valor maior que zero.");
  if (edit.description !== undefined && !edit.description.trim()) throw new Error("A descrição não pode ficar vazia.");
  if (edit.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(edit.date)) throw new Error("Data inválida.");
  const all = await repos.transactions.list();
  const targets = all.filter((t) => inScope(t, ref, scope));
  for (const t of targets) {
    const patch: Partial<Transaction> = {};
    const sign = edit.kind ? (edit.kind === "saida" ? -1 : 1) : Math.sign(t.amount) || -1;
    if (edit.amount !== undefined || edit.kind) patch.amount = sign * (edit.amount ?? Math.abs(t.amount));
    if (edit.description !== undefined) {
      const parc = t.description.match(/\s\((\d+\/\d+)\)$/);
      const desc = edit.description.trim().replace(/\s+/g, " ") + (parc ? ` (${parc[1]})` : "");
      const c = categorize({ description: desc, amount: patch.amount ?? t.amount });
      Object.assign(patch, { description: desc, normalizedDescription: normalizeDescription(desc), merchant: edit.description.trim().replace(/\s+/g, " "), merchantKey: c.merchantKey });
    }
    if (edit.categoryId) Object.assign(patch, { categoryId: edit.categoryId, categorySource: "manual" as const });
    if (edit.accountId) patch.accountId = edit.accountId;
    if (edit.date && t.id === ref.id) patch.date = edit.date;
    await repos.transactions.update(t.id, patch);
  }
  return targets.length;
}

/** Exclui um lançamento (ou este e os próximos / todos da série). Retorna quantos saíram. */
export async function deleteEntry(id: string, scope: SeriesScope = "one", repos: Repositories = getRepositories()): Promise<number> {
  const ref = await repos.transactions.get(id);
  if (!ref) return 0;
  const all = await repos.transactions.list();
  const targets = all.filter((t) => inScope(t, ref, scope));
  for (const t of targets) await repos.transactions.remove(t.id);
  return targets.length;
}

/** Quantos lançamentos a série tem (para perguntar "só este ou todos?"). */
export function seriesSize(all: Transaction[], t: Transaction): number {
  return t.importId ? all.filter((x) => x.importId === t.importId).length : 1;
}
