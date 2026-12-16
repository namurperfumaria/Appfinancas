import type { Transaction } from "@/lib/domain/types";
import { getCategoriaRaiz, getSubcategoria } from "@/lib/categorization/taxonomy";
import { detectRecurrences, type Recurrence } from "@/lib/categorization/recurrence";

/** Fórmulas de docs/01-plano-produto.md §3. Competência = mês civil "AAAA-MM". */

type Tx = Pick<Transaction, "date" | "amount" | "categoryId"> & Partial<Pick<Transaction, "extraordinary" | "recurring" | "id">>;

export const monthOf = (date: string) => date.slice(0, 7);

export function monthsIn(txs: Tx[]): string[] {
  return [...new Set(txs.map((t) => monthOf(t.date)))].sort();
}

export interface MonthSummary {
  month: string;
  /** Receita líquida (R): receitas, sem transferências e resgates. */
  income: number;
  /** Despesas (D): despesas líquidas de estornos, sem fatura, transferências e aportes. */
  expenses: number;
  /** Aportes em investimentos (líquidos de resgates não entram aqui). */
  investments: number;
  /** Fluxo de caixa = R − D. */
  cashFlow: number;
  /** Sobra disponível para investir = R − D − aportes. */
  available: number;
}

function kind(categoryId: string) {
  const s = getSubcategoria(categoryId);
  return { tipo: s.tipo, grupo: s.grupo503020, root: s.categoriaId, sub: s.id };
}

export function summarizeMonth(txs: Tx[], month: string): MonthSummary {
  let income = 0;
  let expenses = 0;
  let investments = 0;
  for (const t of txs) {
    if (monthOf(t.date) !== month) continue;
    const k = kind(t.categoryId);
    if (k.tipo === "receita") income += t.amount;
    else if (k.tipo === "despesa") {
      // crédito "A classificar" não é tratado como estorno: fica fora até ser revisado
      if (k.root === "a_classificar" && t.amount > 0) continue;
      expenses -= t.amount;
    } else if (k.tipo === "investimento" && k.sub !== "investimentos.resgate") investments -= t.amount;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  income = r2(income);
  expenses = r2(expenses);
  investments = r2(investments);
  return {
    month,
    income,
    expenses,
    investments,
    cashFlow: r2(income - expenses),
    available: r2(income - expenses - investments),
  };
}

/** Fluxo de caixa mensal para todos os meses com dados (ou os informados). */
export function monthlyCashFlow(txs: Tx[], months: string[] = monthsIn(txs)): MonthSummary[] {
  return months.map((m) => summarizeMonth(txs, m));
}

export type SavingsBand = "negativa" | "atencao" | "bom" | "otimo";

/** Taxa de poupança = (R − D) / R. null quando não há receita. */
export function savingsRate(s: Pick<MonthSummary, "income" | "expenses">): number | null {
  if (s.income <= 0) return null;
  return (s.income - s.expenses) / s.income;
}

export function savingsBand(rate: number | null): SavingsBand | null {
  if (rate === null) return null;
  if (rate < 0) return "negativa";
  if (rate < 0.1) return "atencao";
  if (rate <= 0.2) return "bom";
  return "otimo";
}

export interface Rule503020 {
  income: number;
  necessidades: number;
  desejos: number;
  /** Poupança = aportes + sobra = R − D. */
  poupanca: number;
  /** Percentuais sobre R (null sem receita). */
  pct: { necessidades: number | null; desejos: number | null; poupanca: number | null };
  targets: { necessidades: number; desejos: number; poupanca: number };
  ok: { necessidades: boolean; desejos: boolean; poupanca: boolean } | null;
}

export const DEFAULT_TARGETS = { necessidades: 0.5, desejos: 0.3, poupanca: 0.2 };

export function rule503020(txs: Tx[], month: string, targets = DEFAULT_TARGETS): Rule503020 {
  const s = summarizeMonth(txs, month);
  let necessidades = 0;
  let desejos = 0;
  for (const t of txs) {
    if (monthOf(t.date) !== month) continue;
    const k = kind(t.categoryId);
    if (k.tipo !== "despesa") continue;
    if (k.grupo === "necessidades") necessidades -= t.amount;
    else if (k.grupo === "desejos") desejos -= t.amount;
  }
  const poupanca = s.income - s.expenses;
  const R = s.income;
  const pct = {
    necessidades: R > 0 ? necessidades / R : null,
    desejos: R > 0 ? desejos / R : null,
    poupanca: R > 0 ? poupanca / R : null,
  };
  return {
    income: R,
    necessidades: Math.round(necessidades * 100) / 100,
    desejos: Math.round(desejos * 100) / 100,
    poupanca: Math.round(poupanca * 100) / 100,
    pct,
    targets,
    ok:
      R > 0
        ? {
            necessidades: pct.necessidades! <= targets.necessidades,
            desejos: pct.desejos! <= targets.desejos,
            poupanca: pct.poupanca! >= targets.poupanca,
          }
        : null,
  };
}

export interface CategorySpend {
  categoryId: string;
  nome: string;
  cor: string;
  total: number;
  share: number;
}

/** Gastos do mês por categoria raiz (despesas líquidas), do maior para o menor. */
export function spendingByCategory(txs: Tx[], month: string): CategorySpend[] {
  const map = new Map<string, number>();
  for (const t of txs) {
    if (monthOf(t.date) !== month) continue;
    const s = getSubcategoria(t.categoryId);
    if (s.tipo !== "despesa" || (s.categoriaId === "a_classificar" && t.amount > 0)) continue;
    map.set(s.categoriaId, (map.get(s.categoriaId) ?? 0) - t.amount);
  }
  const total = [...map.values()].reduce((a, b) => a + b, 0);
  return [...map.entries()]
    .filter(([, v]) => v > 0.004)
    .map(([id, v]) => {
      const root = getCategoriaRaiz(id);
      return {
        categoryId: id,
        nome: id === "a_classificar" ? "A classificar" : root?.nome ?? id,
        cor: root?.cor ?? "#94A3B8",
        total: Math.round(v * 100) / 100,
        share: total > 0 ? v / total : 0,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/** Despesas por dia do mês (para o cronograma). Chave = "AAAA-MM-DD". */
export function dailySpending(txs: Tx[], month: string): Map<string, { expenses: number; income: number; count: number }> {
  const map = new Map<string, { expenses: number; income: number; count: number }>();
  for (const t of txs) {
    if (monthOf(t.date) !== month) continue;
    const k = kind(t.categoryId);
    const cur = map.get(t.date) ?? { expenses: 0, income: 0, count: 0 };
    if (k.tipo === "despesa" && !(k.root === "a_classificar" && t.amount > 0)) cur.expenses -= t.amount;
    else if (k.tipo === "receita") cur.income += t.amount;
    cur.count++;
    map.set(t.date, cur);
  }
  return map;
}

const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export interface MonthProjection {
  month: string;
  realized: number;
  pendingRecurring: number;
  variableEstimate: number;
  projected: number;
  daysElapsed: number;
  daysRemaining: number;
  pending: Recurrence[];
}

/**
 * Projeção do mês = D realizado até hoje + recorrentes previstas ainda não ocorridas
 * + (média diária das variáveis × dias restantes).
 * `today` = "AAAA-MM-DD". Para meses passados, projeção = realizado.
 */
export function projectMonth(txs: Transaction[], month: string, today: string, recurrences?: Recurrence[]): MonthProjection {
  const total = daysInMonth(month);
  const realizedTx = txs.filter((t) => monthOf(t.date) === month && t.date <= today);
  const realized = summarizeMonth(realizedTx, month).expenses;
  const todayMonth = monthOf(today);
  if (month < todayMonth) {
    return { month, realized, pendingRecurring: 0, variableEstimate: 0, projected: realized, daysElapsed: total, daysRemaining: 0, pending: [] };
  }
  const daysElapsed = month === todayMonth ? Number(today.slice(8, 10)) : 0;
  const daysRemaining = total - daysElapsed;

  const recs = (recurrences ?? detectRecurrences(txs)).filter(
    (r) => r.averageAmount < 0 && getSubcategoria(r.categoryId).tipo === "despesa",
  );
  const seenThisMonth = new Set(
    realizedTx.filter((t) => t.amount < 0).map((t) => t.merchantKey),
  );
  const pending = recs.filter((r) => !seenThisMonth.has(r.merchantKey) && r.dayOfMonth > daysElapsed);
  const pendingRecurring = -pending.reduce((s, r) => s + r.averageAmount, 0);

  const recurringKeys = new Set(recs.map((r) => r.merchantKey));
  const variableRealized = summarizeMonth(
    realizedTx.filter((t) => !recurringKeys.has(t.merchantKey)),
    month,
  ).expenses;
  let dailyVariable = daysElapsed > 0 ? variableRealized / daysElapsed : 0;
  if (daysElapsed === 0) {
    // mês futuro: usa a média diária de variáveis dos meses anteriores
    const prev = monthsIn(txs).filter((m) => m < month).slice(-3);
    const vals = prev.map(
      (m) => summarizeMonth(txs.filter((t) => !recurringKeys.has(t.merchantKey)), m).expenses / daysInMonth(m),
    );
    dailyVariable = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  const variableEstimate = Math.max(0, dailyVariable) * daysRemaining;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    month,
    realized: r2(realized),
    pendingRecurring: r2(pendingRecurring),
    variableEstimate: r2(variableEstimate),
    projected: r2(realized + pendingRecurring + variableEstimate),
    daysElapsed,
    daysRemaining,
    pending,
  };
}

/**
 * Custo de vida mensal (CV) = média das despesas dos últimos `n` meses com dados até `refMonth`,
 * excluindo gastos marcados como extraordinários.
 */
export function costOfLiving(txs: Tx[], refMonth: string, n = 6): number {
  const regular = txs.filter((t) => !t.extraordinary);
  const months = monthsIn(regular).filter((m) => m <= refMonth).slice(-n);
  if (!months.length) return 0;
  const total = months.reduce((s, m) => s + summarizeMonth(regular, m).expenses, 0);
  return Math.round((total / months.length) * 100) / 100;
}

/** Reserva de emergência em meses cobertos = saldo da reserva / CV. */
export function emergencyReserveMonths(reserveBalance: number, monthlyCostOfLiving: number): number | null {
  if (monthlyCostOfLiving <= 0) return null;
  return Math.round((reserveBalance / monthlyCostOfLiving) * 10) / 10;
}

/** Comprometimento com dívida = parcelas/juros de dívidas / R. */
export function debtCommitment(txs: Tx[], month: string): number | null {
  const s = summarizeMonth(txs, month);
  if (s.income <= 0) return null;
  const debt = txs
    .filter((t) => monthOf(t.date) === month && getSubcategoria(t.categoryId).categoriaId === "dividas")
    .reduce((acc, t) => acc - t.amount, 0);
  return debt / s.income;
}
