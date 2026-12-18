"use client";

import { useMemo, useState } from "react";
import { detectRecurrences, type Recurrence } from "@/lib/categorization/recurrence";
import { isNeutral } from "@/lib/categorization/taxonomy";
import { dailySpending } from "@/lib/metrics";
import { formatBRL, formatBRLCompact, formatCompactNumber, formatDate, formatDateShort, formatDayHeader, formatMonth, formatSignedBRL } from "@/lib/format/brl";
import { MonthPicker } from "@/components/MonthPicker";
import { CategoryChip, Kpi, TxRow } from "@/components/ui";
import { useFinanceData } from "@/components/useFinanceData";
import { DataError } from "@/components/DataError";
import { Icon } from "@/components/Icons";
import { invoices, invoicesDueIn } from "@/lib/metrics/fatura";

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

interface Predicted {
  date: string;
  rec: Recurrence;
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function SchedulePage() {
  const { loading, error, transactions, accounts, months, month, setMonth } = useFinanceData();
  const [selected, setSelected] = useState<string | null>(null);
  const today = todayIso();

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
      .map((r) => ({ date: `${month}-${String(Math.min(r.dayOfMonth, days)).padStart(2, "0")}`, rec: r }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const maxExpense = Math.max(1, ...[...daily.values()].map((d) => d.expenses));
    const totalExpenses = [...daily.values()].reduce((s, d) => s + d.expenses, 0);
    const predictedOut = -predicted.filter((p) => p.rec.averageAmount < 0).reduce((s, p) => s + p.rec.averageAmount, 0);
    const predictedIn = predicted.filter((p) => p.rec.averageAmount > 0).reduce((s, p) => s + p.rec.averageAmount, 0);
    const faturas = invoicesDueIn(invoices(transactions, accounts, today), month);
    const faturasTotal = faturas.reduce((s, f) => s + f.total, 0);
    return { days, firstWeekday, daily, monthTx, predicted, maxExpense, totalExpenses, predictedOut, predictedIn, faturas, faturasTotal };
  }, [transactions, accounts, month, today]);

  if (loading) return <p className="muted">Carregando…</p>;
  if (error) return <DataError message={error} />;

  const cells: (string | null)[] = [
    ...Array(data.firstWeekday).fill(null),
    ...Array.from({ length: data.days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  const dayTx = selected ? data.monthTx.filter((t) => t.date === selected) : [];
  const dayPred = selected ? data.predicted.filter((p) => p.date === selected) : [];
  const dayFat = selected ? data.faturas.filter((f) => f.due === selected) : [];
  const dayTotal = dayTx.reduce((s, t) => s + (t.amount < 0 && !isNeutral(t.categoryId) ? -t.amount : 0), 0);
  const outCount = data.predicted.filter((p) => p.rec.averageAmount < 0).length;
  const title = formatMonth(month);

  return (
    <div>
      <div className="head">
        <div>
          <div className="eyebrow">Cronograma</div>
          <h1>{title.charAt(0).toUpperCase() + title.slice(1)}</h1>
        </div>
        <MonthPicker months={months} value={month} onChange={(m) => { setMonth(m); setSelected(null); }} />
      </div>

      <section className={`grid ${data.faturas.length ? "g4" : "g3k"}`} aria-label="Resumo do mês">
        <Kpi label="Gastos" value={formatBRLCompact(data.totalExpenses)} title={formatBRL(data.totalExpenses)} />
        {data.faturas.length > 0 && (
          <Kpi
            label="Faturas"
            value={formatBRLCompact(data.faturasTotal)}
            title={formatBRL(data.faturasTotal)}
            delta={<span className="sub">{data.faturas.length} cartão{data.faturas.length > 1 ? "ões" : ""}</span>}
          />
        )}
        <Kpi
          label="Contas a vencer"
          value={formatBRLCompact(data.predictedOut)}
          title={formatBRL(data.predictedOut)}
          delta={outCount > 0 ? <span className="sub">{outCount} conta{outCount > 1 ? "s" : ""}</span> : undefined}
        />
        <Kpi label="Entradas previstas" value={formatBRLCompact(data.predictedIn)} title={formatBRL(data.predictedIn)} valueClass={data.predictedIn > 0 ? "pos" : ""} />
      </section>

      <div className="grid g3 mt">
        <div className="card">
          <div className="cal" role="grid" aria-label={`Calendário de ${title}`}>
            {WEEKDAYS.map((w) => (
              <div key={w} className="wd" role="columnheader">{w}</div>
            ))}
            {cells.map((date, i) => {
              if (!date) return <div key={`e${i}`} className="empty" aria-hidden />;
              const d = data.daily.get(date);
              const preds = data.predicted.filter((p) => p.date === date);
              const predOut = -preds.filter((p) => p.rec.averageAmount < 0).reduce((s, p) => s + p.rec.averageAmount, 0);
              const fat = data.faturas.filter((f) => f.due === date).reduce((s, f) => s + f.total, 0);
              const ratio = d?.expenses ? d.expenses / data.maxExpense : 0;
              const heat = ratio > 0.66 ? "heat3" : ratio > 0.33 ? "heat2" : ratio > 0 ? "heat1" : "";
              const label = [
                formatDate(date),
                d?.expenses ? `gastos ${formatBRL(d.expenses)}` : null,
                d?.income ? `entradas ${formatBRL(d.income)}` : null,
                preds.length ? `${preds.length} previsto(s)` : null,
                fat ? `fatura ${formatBRL(fat)}` : null,
              ].filter(Boolean).join(", ");
              return (
                <button
                  key={date}
                  type="button"
                  className={`day ${heat} ${date === today ? "today" : ""}`}
                  aria-pressed={selected === date}
                  aria-label={label}
                  title={label}
                  onClick={() => setSelected(selected === date ? null : date)}
                >
                  <span className="d">{Number(date.slice(8))}</span>
                  {d && d.expenses > 0 && <span className="v">{formatCompactNumber(d.expenses)}</span>}
                  {d && d.income > 0 && <span className="v pos">+{formatCompactNumber(d.income)}</span>}
                  {predOut > 0 && !(d && d.expenses > 0) && <span className="v prev">{formatCompactNumber(predOut)}</span>}
                  <span className="marks" aria-hidden>
                    {fat > 0 && <i style={{ background: "var(--cor-acento)" }} />}
                    {predOut > 0 && <i style={{ background: "var(--cor-atencao)" }} />}
                    {((d && d.income > 0) || preds.some((p) => p.rec.averageAmount > 0)) && <i style={{ background: "var(--cor-positivo)" }} />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="legend-inline" style={{ marginTop: 12 }}>
            <span className="sub"><span className="dot" style={{ background: "var(--cor-acento)" }} /> Fatura</span>
            <span className="sub"><span className="dot" style={{ background: "var(--cor-atencao)" }} /> Conta</span>
            <span className="sub"><span className="dot" style={{ background: "var(--cor-positivo)" }} /> Entrada</span>
          </div>
        </div>

        <div className="stack">
          {selected && (
            <div className="card">
              <div className="card-h">
                <h2>{formatDayHeader(selected)}</h2>
                <span className="num" style={{ fontWeight: 600 }}>{formatBRLCompact(dayTotal)}</span>
              </div>
              {dayFat.map((f) => (
                <div key={f.accountId} className="fatura-row">
                  <span className="fatura-ic"><Icon name="card" /></span>
                  <div className="t ellipsis">Fatura {f.nome}</div>
                  <span className="v">{formatBRL(f.total)}</span>
                </div>
              ))}
              {dayTx.length + dayPred.length + dayFat.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>Nenhum lançamento neste dia.</p>
              ) : (
                <>
                  {dayTx.map((t) => (
                    <TxRow
                      key={t.id}
                      categoryId={t.categoryId}
                      title={t.merchant}
                      meta={<CategoryChip categoryId={t.categoryId} />}
                      value={formatSignedBRL(t.amount)}
                      valueClass={isNeutral(t.categoryId) ? "neutral" : t.amount > 0 ? "pos" : ""}
                    />
                  ))}
                  {dayPred.map((p) => (
                    <TxRow
                      key={p.rec.merchantKey}
                      categoryId={p.rec.categoryId}
                      title={p.rec.merchant}
                      meta={<><CategoryChip categoryId={p.rec.categoryId} /><span className="pill at sm">previsto</span></>}
                      value={formatSignedBRL(p.rec.averageAmount)}
                      valueClass="neutral"
                    />
                  ))}
                </>
              )}
            </div>
          )}

          {data.faturas.length > 0 && (
            <div className="card">
              <div className="card-h">
                <h2>Faturas do mês</h2>
              </div>
              {data.faturas.map((f) => (
                <div key={f.accountId} className="fatura-row">
                  <span className="fatura-ic"><Icon name="card" /></span>
                  <div style={{ minWidth: 0 }}>
                    <div className="t ellipsis">{f.nome}</div>
                    <div className="sub">vence {formatDateShort(f.due)}</div>
                  </div>
                  <span className="v">{formatBRL(f.total)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="card">
            <div className="card-h">
              <h2>Previstos no mês</h2>
              <span className="sub">valor médio</span>
            </div>
            {data.predicted.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>Nada pendente.</p>
            ) : (
              data.predicted.map((p) => (
                <TxRow
                  key={p.rec.merchantKey}
                  categoryId={p.rec.categoryId}
                  title={p.rec.merchant}
                  meta={<><span>vence {formatDateShort(p.date)}</span><span>· {p.rec.isSubscription ? "assinatura" : p.rec.averageAmount > 0 ? "entrada" : "conta fixa"}</span></>}
                  value={formatSignedBRL(p.rec.averageAmount)}
                  valueClass={p.rec.averageAmount > 0 ? "pos" : ""}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
