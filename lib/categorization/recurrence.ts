import type { Transaction } from "@/lib/domain/types";
import { getSubcategoria, isNeutral } from "./taxonomy";

export interface Recurrence {
  merchantKey: string;
  merchant: string;
  categoryId: string;
  /** Valor médio (negativo = despesa recorrente, positivo = receita recorrente). */
  averageAmount: number;
  lastAmount: number;
  /** Dia típico do mês (1–31). */
  dayOfMonth: number;
  occurrences: number;
  months: string[];
  lastDate: string;
  /** Próxima data prevista "AAAA-MM-DD". */
  nextDate: string;
  /** Assinatura: categoria assinaturas.* ou recorrência mensal de valor pequeno/estável. */
  isSubscription: boolean;
  /** Aumento de preço na última cobrança (> 5% sobre a média anterior). */
  priceIncrease?: number;
  transactionIds: string[];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function addMonth(date: string, day: number): string {
  const [y, m] = date.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/**
 * Detecta recorrências mensais: mesmo estabelecimento, mesmo sentido, valor ±5% da mediana
 * (assinaturas podem variar por IOF/câmbio), em pelo menos `minMonths` meses distintos,
 * com intervalo médio entre 25 e 35 dias.
 */
export function detectRecurrences(txs: Transaction[], minMonths = 2, tolerance = 0.05): Recurrence[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (isNeutral(t.categoryId)) continue;
    const key = `${t.merchantKey}|${t.amount < 0 ? "D" : "C"}`;
    const g = groups.get(key) ?? [];
    g.push(t);
    groups.set(key, g);
  }
  const out: Recurrence[] = [];
  for (const g of groups.values()) {
    if (g.length < minMonths) continue;
    const med = median(g.map((t) => Math.abs(t.amount)));
    const similar = g
      .filter((t) => Math.abs(Math.abs(t.amount) - med) <= med * tolerance)
      .sort((a, b) => a.date.localeCompare(b.date));
    // uma ocorrência por mês (a mais próxima da mediana)
    const byMonth = new Map<string, Transaction>();
    for (const t of similar) {
      const m = t.date.slice(0, 7);
      const cur = byMonth.get(m);
      if (!cur || Math.abs(Math.abs(t.amount) - med) < Math.abs(Math.abs(cur.amount) - med)) byMonth.set(m, t);
    }
    const items = [...byMonth.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (items.length < minMonths) continue;
    // contas recorrentes aparecem ~1x por mês e em quase todos os meses em que o estabelecimento aparece
    const groupMonths = new Set(g.map((t) => t.date.slice(0, 7))).size;
    if (g.length / groupMonths > 1.5 || items.length < Math.ceil(groupMonths * 0.75) - 1) continue;
    // reajuste: cobrança num mês posterior com valor até 30% acima da mediana entra como última ocorrência
    const lastMonth = items[items.length - 1].date.slice(0, 7);
    const hike = g
      .filter((t) => t.date.slice(0, 7) > lastMonth && Math.abs(t.amount) > med && Math.abs(t.amount) <= med * 1.3)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (hike) items.push(hike);
    const gaps = items.slice(1).map((t, i) => (Date.parse(t.date) - Date.parse(items[i].date)) / 86_400_000);
    const avgGap = gaps.reduce((s, x) => s + x, 0) / gaps.length;
    if (avgGap < 25 || avgGap > 35) continue;

    const last = items[items.length - 1];
    const avg = items.reduce((s, t) => s + t.amount, 0) / items.length;
    const day = Math.round(median(items.map((t) => Number(t.date.slice(8, 10)))));
    const sub = getSubcategoria(last.categoryId);
    const prev = items.slice(0, -1);
    const prevAvg = prev.reduce((s, t) => s + Math.abs(t.amount), 0) / prev.length;
    const increase = Math.abs(last.amount) / prevAvg - 1;
    out.push({
      merchantKey: last.merchantKey,
      merchant: last.merchant,
      categoryId: last.categoryId,
      averageAmount: Math.round(avg * 100) / 100,
      lastAmount: last.amount,
      dayOfMonth: day,
      occurrences: items.length,
      months: items.map((t) => t.date.slice(0, 7)),
      lastDate: last.date,
      nextDate: addMonth(last.date, day),
      isSubscription: last.amount < 0 && (sub.categoriaId === "assinaturas" || (sub.categoriaId === "a_classificar" && Math.abs(avg) < 200)),
      ...(increase > 0.05 ? { priceIncrease: Math.round(increase * 1000) / 1000 } : {}),
      transactionIds: items.map((t) => t.id),
    });
  }
  return out.sort((a, b) => a.averageAmount - b.averageAmount);
}

/** Detecta cobranças duplicadas: mesmo estabelecimento e valor no mesmo dia, em assinaturas. */
export function detectDuplicateCharges(txs: Transaction[]): Transaction[][] {
  const map = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.amount >= 0 || getSubcategoria(t.categoryId).categoriaId !== "assinaturas") continue;
    const k = `${t.merchantKey}|${t.date}|${t.amount}`;
    map.set(k, [...(map.get(k) ?? []), t]);
  }
  return [...map.values()].filter((g) => g.length > 1);
}
