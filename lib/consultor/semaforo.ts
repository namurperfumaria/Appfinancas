import type { Account, Settings, Transaction } from "@/lib/domain/types";
import { costOfLiving, debtCommitment, monthsIn, savingsRate, summarizeMonth } from "@/lib/metrics";
import { emergencyReservePlan } from "@/lib/goals";

/**
 * Semáforo de saúde financeira do modo consultor.
 * Limiares do plano de produto (docs/01-plano-produto.md §3) e do protótipo (statusCli):
 * - Vermelho (Crítico): poupança < 0% OU dívida/renda > 40% OU reserva < 1 mês;
 * - Amarelo (Atenção): poupança < 10% OU dívida/renda > 30% OU reserva < 3 meses;
 * - Verde (Saudável): demais casos.
 * Indicador sem dado (sem receita, sem custo de vida) não pesa; sem nenhum indicador → "sem_dados".
 */
export interface LimiaresSemaforo {
  /** Taxa de poupança: vermelho/amarelo ABAIXO de. */
  poupanca: { vermelho: number; amarelo: number };
  /** Dívida / renda: vermelho/amarelo ACIMA de. */
  divida: { vermelho: number; amarelo: number };
  /** Meses de reserva: vermelho/amarelo ABAIXO de. */
  reservaMeses: { vermelho: number; amarelo: number };
}

export const LIMIARES_SEMAFORO: Readonly<LimiaresSemaforo> = Object.freeze({
  poupanca: { vermelho: 0, amarelo: 0.1 },
  divida: { vermelho: 0.4, amarelo: 0.3 },
  reservaMeses: { vermelho: 1, amarelo: 3 },
});

export type CorSemaforo = "verde" | "amarelo" | "vermelho" | "sem_dados";

export const ROTULO_SEMAFORO: Record<CorSemaforo, string> = {
  verde: "Saudável",
  amarelo: "Atenção",
  vermelho: "Crítico",
  sem_dados: "Sem dados",
};

/** Ordem de atendimento (crítico primeiro). */
export const PRIORIDADE_SEMAFORO: Record<CorSemaforo, number> = { vermelho: 0, amarelo: 1, sem_dados: 2, verde: 3 };

export interface IndicadoresSaude {
  /** Taxa de poupança (R − D) / R; null sem receita. */
  taxaPoupanca: number | null;
  /** Dívidas / R; null sem receita. */
  comprometimentoDivida: number | null;
  /** Meses de custo de vida cobertos pela reserva; null sem custo de vida. */
  mesesReserva: number | null;
}

export interface ResultadoSemaforo {
  cor: CorSemaforo;
  rotulo: string;
  motivos: string[];
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function classificarSemaforo(ind: IndicadoresSaude, L: LimiaresSemaforo = LIMIARES_SEMAFORO): ResultadoSemaforo {
  const { taxaPoupanca: p, comprometimentoDivida: d, mesesReserva: r } = ind;
  if (p === null && d === null && r === null) return { cor: "sem_dados", rotulo: ROTULO_SEMAFORO.sem_dados, motivos: ["Sem extratos suficientes"] };

  const vermelho: string[] = [];
  const amarelo: string[] = [];
  if (p !== null) {
    if (p < L.poupanca.vermelho) vermelho.push(`Poupança negativa (${pct(p)})`);
    else if (p < L.poupanca.amarelo) amarelo.push(`Poupança abaixo de ${pct(L.poupanca.amarelo)} (${pct(p)})`);
  }
  if (d !== null) {
    if (d > L.divida.vermelho) vermelho.push(`Dívida acima de ${pct(L.divida.vermelho)} da renda (${pct(d)})`);
    else if (d > L.divida.amarelo) amarelo.push(`Dívida acima de ${pct(L.divida.amarelo)} da renda (${pct(d)})`);
  }
  if (r !== null) {
    if (r < L.reservaMeses.vermelho) vermelho.push(`Reserva abaixo de ${L.reservaMeses.vermelho} mês`);
    else if (r < L.reservaMeses.amarelo) amarelo.push(`Reserva abaixo de ${L.reservaMeses.amarelo} meses`);
  }
  if (vermelho.length) return { cor: "vermelho", rotulo: ROTULO_SEMAFORO.vermelho, motivos: [...vermelho, ...amarelo] };
  if (amarelo.length) return { cor: "amarelo", rotulo: ROTULO_SEMAFORO.amarelo, motivos: amarelo };
  return { cor: "verde", rotulo: ROTULO_SEMAFORO.verde, motivos: [] };
}

export interface ResumoCliente extends IndicadoresSaude {
  /** Mês de referência (último mês com receita; senão o último com dados). */
  mesReferencia: string | null;
  renda: number;
  despesas: number;
  /** Data do lançamento mais recente. */
  ultimoLancamento: string | null;
  semaforo: ResultadoSemaforo;
}

/** Calcula os indicadores do cliente com lib/metrics e lib/goals (as mesmas fórmulas do painel e das metas). */
export function resumoCliente(data: { transactions: Transaction[]; accounts: Account[]; settings: Settings }, refMonth?: string): ResumoCliente {
  const { transactions: txs, accounts, settings } = data;
  const months = monthsIn(txs);
  const ref = refMonth ?? [...months].reverse().find((m) => summarizeMonth(txs, m).income > 0) ?? months[months.length - 1] ?? null;
  const ultimoLancamento = txs.reduce<string | null>((max, t) => (!max || t.date > max ? t.date : max), null);
  if (!ref) {
    const ind = { taxaPoupanca: null, comprometimentoDivida: null, mesesReserva: null };
    return { ...ind, mesReferencia: null, renda: 0, despesas: 0, ultimoLancamento, semaforo: classificarSemaforo(ind) };
  }
  const s = summarizeMonth(txs, ref);
  const reserve = (settings.reserveBalance ?? 0) + accounts.filter((a) => a.ehReserva).reduce((acc, a) => acc + (a.saldo ?? 0), 0);
  const plan = emergencyReservePlan(reserve, costOfLiving(txs, ref, 6), settings.reserveTargetMonths);
  const ind: IndicadoresSaude = {
    taxaPoupanca: savingsRate(s),
    comprometimentoDivida: debtCommitment(txs, ref),
    mesesReserva: plan.monthsCovered,
  };
  return { ...ind, mesReferencia: ref, renda: s.income, despesas: s.expenses, ultimoLancamento, semaforo: classificarSemaforo(ind) };
}
