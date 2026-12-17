import type { Goal } from "@/lib/domain/types";

/**
 * Cálculos de metas (docs/02-design-system.md §7.6 e docs/01-plano-produto.md §3):
 * - reserva de emergência: meses cobertos vs. meta em meses de custo de vida;
 * - metas livres: aporte mensal necessário = (alvo − guardado) / meses restantes.
 * Datas "AAAA-MM-DD" (sem fuso).
 */

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export const DEFAULT_RESERVE_TARGET_MONTHS = 6;
/** Opções de meta da reserva por perfil (CLT sem dependentes, com dependentes, autônomo/PJ). */
export const RESERVE_TARGET_OPTIONS = [3, 6, 12] as const;

/**
 * Meses restantes até o prazo, contando o mês atual como um aporte.
 * Prazo no mês atual (ainda não vencido) → 1. Prazo vencido → 0.
 */
export function monthsUntil(today: string, deadline: string): number {
  if (deadline < today) return 0;
  const [ty, tm] = today.split("-").map(Number);
  const [dy, dm] = deadline.split("-").map(Number);
  return Math.max(1, (dy - ty) * 12 + (dm - tm));
}

export type GoalStatus = "concluida" | "no_prazo" | "vencida" | "sem_prazo";

export interface GoalProgress {
  goal: Goal;
  /** Quanto falta (≥ 0). */
  remaining: number;
  /** Fração atingida, 0–1. */
  progress: number;
  /** Meses restantes até o prazo (null sem prazo). */
  monthsLeft: number | null;
  /** Aporte mensal necessário para chegar no prazo (null sem prazo, vencida ou concluída). */
  monthlyContribution: number | null;
  status: GoalStatus;
}

export function goalProgress(goal: Goal, today: string): GoalProgress {
  const remaining = r2(Math.max(0, goal.valorAlvo - goal.valorAtual));
  const progress = goal.valorAlvo > 0 ? clamp01(goal.valorAtual / goal.valorAlvo) : 0;
  if (remaining === 0) {
    return { goal, remaining, progress: 1, monthsLeft: goal.prazo ? monthsUntil(today, goal.prazo) : null, monthlyContribution: null, status: "concluida" };
  }
  if (!goal.prazo) return { goal, remaining, progress, monthsLeft: null, monthlyContribution: null, status: "sem_prazo" };
  const monthsLeft = monthsUntil(today, goal.prazo);
  if (monthsLeft === 0) return { goal, remaining, progress, monthsLeft, monthlyContribution: null, status: "vencida" };
  return { goal, remaining, progress, monthsLeft, monthlyContribution: r2(remaining / monthsLeft), status: "no_prazo" };
}

/** Soma dos aportes mensais necessários das metas no prazo. */
export function totalMonthlyContribution(items: GoalProgress[]): number {
  return r2(items.reduce((s, g) => s + (g.monthlyContribution ?? 0), 0));
}

export type ReserveStatus = "sem_dados" | "critica" | "parcial" | "completa";

export interface EmergencyReservePlan {
  /** Saldo atual da reserva. */
  balance: number;
  /** Custo de vida mensal usado no cálculo. */
  monthlyCost: number;
  /** Meta em meses de custo de vida. */
  targetMonths: number;
  /** Valor alvo = custo de vida × meses da meta. */
  target: number;
  /** Meses cobertos hoje (1 casa) — null sem custo de vida. */
  monthsCovered: number | null;
  /** Fração da meta atingida, 0–1. */
  progress: number;
  /** Quanto falta para a meta (≥ 0). */
  remaining: number;
  /** Aporte mensal para completar em `horizonMonths` meses (0 se completa). */
  suggestedMonthly: number;
  horizonMonths: number;
  status: ReserveStatus;
}

/**
 * Plano da reserva de emergência. Status: < 1 mês coberto = crítica; abaixo da meta = parcial.
 * `horizonMonths` (padrão 12) define o aporte sugerido para completar a reserva.
 */
export function emergencyReservePlan(
  balance: number,
  monthlyCost: number,
  targetMonths = DEFAULT_RESERVE_TARGET_MONTHS,
  horizonMonths = 12,
): EmergencyReservePlan {
  const months = targetMonths > 0 ? targetMonths : DEFAULT_RESERVE_TARGET_MONTHS;
  const bal = Math.max(0, balance);
  if (monthlyCost <= 0) {
    return { balance: r2(bal), monthlyCost: 0, targetMonths: months, target: 0, monthsCovered: null, progress: 0, remaining: 0, suggestedMonthly: 0, horizonMonths, status: "sem_dados" };
  }
  const target = r2(monthlyCost * months);
  const remaining = r2(Math.max(0, target - bal));
  const monthsCovered = Math.round((bal / monthlyCost) * 10) / 10;
  const status: ReserveStatus = remaining === 0 ? "completa" : bal / monthlyCost < 1 ? "critica" : "parcial";
  return {
    balance: r2(bal),
    monthlyCost: r2(monthlyCost),
    targetMonths: months,
    target,
    monthsCovered,
    progress: clamp01(bal / target),
    remaining,
    suggestedMonthly: r2(remaining / Math.max(1, horizonMonths)),
    horizonMonths,
    status,
  };
}

/** Converte texto digitado em pt-BR ("1.234,56", "1234.56", "R$ 300") em número; NaN se inválido. */
export function parseMoneyInput(raw: string): number {
  const s = raw.replace(/R\$|\s/g, "").trim();
  if (!s) return NaN;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}
