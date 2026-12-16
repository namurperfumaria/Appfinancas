"use client";

import { useMemo, useState } from "react";
import { detectRecurrences, type Recurrence } from "@/lib/categorization/recurrence";
import { categoryLabel, isNeutral } from "@/lib/categorization/taxonomy";
import { dailySpending } from "@/lib/metrics";
import { formatBRL, formatBRLCompact, formatDate, formatMonth } from "@/lib/format/brl";
import { MonthPicker } from "@/components/MonthPicker";
import { useFinanceData } from "@/components/useFinanceData";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

interface Predicted {
  date: string;
  rec: Recurrence;
}

export default function SchedulePage() {
  const { loading, transactions, months, month, setMonth } = useFinanceData();
  const [selected, setSelected] = useState<string | null>(null);

  const data = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const daily = dailySpending(transactions, month);
    const monthTx = transactions.filter((t) => t.date.startsWith(month));
    const seen = new Set(monthTx.map((t) => `${t.merchantKey}|${t.amount < 0 ? "D" : "C"}`));
    // previstos: recorrentes que ainda não ocorreram neste mês (e cujo histórico é anterior a ele)
    const predicted: Predicted[] = detectRecurrences(transactions)
      .filter((r) => {
        const lastMonth = r.lastDate.slice(0, 7);
        return lastMonth < month && !seen.has(`${r.merchantKey}|${r.averageAmount < 0 ? "D" : "C"}`);
      })
      .map((r) => ({ date: `${month}-${String(Math.min(r.dayOfMonth, days)).padStart(2, "0")}`, rec: r }));
    const maxExpense = Math.max(1, ...[...daily.values()].map((d) => d.expenses));
    const totalExpenses = [...daily.values()].reduce((s, d) => s + d.expenses, 0);
    const predictedOut = -predicted.filter((p) => p.rec.averageAmount < 0).reduce((s, p) => s + p.rec.averageAmount, 0);
    const predictedIn = predicted.filter((p) => p.rec.averageAmount > 0).reduce((s, p) => s + p.rec.averageAmount, 0);
    return { days, firstWeekday, daily, monthTx, predicted, maxExpense, totalExpenses, predictedOut, predictedIn };
  }, [transactions, month]);

  if (loading) return <p className="muted">Carregando…</p>;

  const cells: (string | null)[] = [
    ...Array(data.firstWeekday).fill(null),
    ...Array.from({ length: data.days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  const dayTx = selected ? data.monthTx.filter((t) => t.date === selected) : [];
  const dayPred = selected ? data.predicted.filter((p) => p.date === selected) : [];

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Cronograma mensal</h1>
          <p className="muted">Gastos por dia em {formatMonth(month)} e contas recorrentes previstas.</p>
        </div>
        <MonthPicker months={months} value={month} onChange={(m) => { setMonth(m); setSelected(null); }} />
      </div>

      <section className="grid grid-kpi">
        <div className="card">
          <div className="kpi-label">Despesas realizadas</div>
          <div className="kpi-value neg">{formatBRL(data.totalExpenses)}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Saídas recorrentes previstas</div>
          <div className="kpi-value">{formatBRL(data.predictedOut)}</div>
          <div className="kpi-sub">{data.predicted.filter((p) => p.rec.averageAmount < 0).length} conta(s) a vencer</div>
        </div>
        <div className="card">
          <div className="kpi-label">Entradas previstas</div>
          <div className="kpi-value pos">{formatBRL(data.predictedIn)}</div>
        </div>
      </section>

      <div className="card">
        <div className="legend" style={{ marginBottom: 10 }}>
          <span><i className="dot" style={{ background: "var(--color-expense)" }} /> barra = volume de gastos do dia</span>
          <span><span className="cal-tag">previsto</span> conta recorrente ainda não lançada</span>
        </div>
        <div className="calendar" role="grid" aria-label={`Calendário de ${formatMonth(month)}`}>
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-head" role="columnheader">{w}</div>
          ))}
          {cells.map((date, i) => {
            if (!date) return <div key={`e${i}`} className="cal-day" data-empty="true" aria-hidden />;
            const d = data.daily.get(date);
            const preds = data.predicted.filter((p) => p.date === date);
            const label = [
              formatDate(date),
              d?.expenses ? `gastos ${formatBRL(d.expenses)}` : null,
              d?.income ? `entradas ${formatBRL(d.income)}` : null,
              preds.length ? `${preds.length} previsto(s)` : null,
            ].filter(Boolean).join(", ");
            return (
              <button
                key={date}
                type="button"
                className="cal-day"
                aria-pressed={selected === date}
                aria-label={label}
                title={label}
                onClick={() => setSelected(selected === date ? null : date)}
              >
                <span className="cal-num">{Number(date.slice(8))}</span>
                {d && d.expenses > 0 && <span className="num neg">{formatBRLCompact(d.expenses)}</span>}
                {d && d.income > 0 && <span className="num pos">+{formatBRLCompact(d.income)}</span>}
                {preds.slice(0, 2).map((p) => (
                  <span key={p.rec.merchantKey} className="cal-tag">{p.rec.merchant}</span>
                ))}
                {d && d.expenses > 0 && (
                  <span className="cal-heat" style={{ width: `${Math.max(8, (d.expenses / data.maxExpense) * 100)}%` }} aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2>{selected ? `Lançamentos de ${formatDate(selected)}` : "Contas previstas no mês"}</h2>
        {selected ? (
          dayTx.length + dayPred.length === 0 ? (
            <p className="muted">Nada neste dia.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <tbody>
                  {dayTx.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.merchant}</strong><div className="kpi-sub">{categoryLabel(t.categoryId)}</div></td>
                      <td className={`right num ${isNeutral(t.categoryId) ? "muted" : t.amount < 0 ? "neg" : "pos"}`}>{formatBRL(t.amount)}</td>
                    </tr>
                  ))}
                  {dayPred.map((p) => (
                    <tr key={p.rec.merchantKey}>
                      <td><strong>{p.rec.merchant}</strong> <span className="badge">previsto</span><div className="kpi-sub">{categoryLabel(p.rec.categoryId)}</div></td>
                      <td className="right num muted">{formatBRL(p.rec.averageAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : data.predicted.length === 0 ? (
          <p className="muted">Nenhuma conta recorrente pendente neste mês.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Vencimento</th><th>Estabelecimento</th><th className="right">Valor médio</th></tr></thead>
              <tbody>
                {[...data.predicted].sort((a, b) => a.date.localeCompare(b.date)).map((p) => (
                  <tr key={p.rec.merchantKey}>
                    <td className="num">{formatDate(p.date)}</td>
                    <td>{p.rec.merchant}<div className="kpi-sub">{categoryLabel(p.rec.categoryId)}</div></td>
                    <td className={`right num ${p.rec.averageAmount < 0 ? "neg" : "pos"}`}>{formatBRL(p.rec.averageAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
