"use client";

import Link from "next/link";
import { AtalhoBanner } from "@/components/AtalhoBanner";
import { useMemo } from "react";
import { useFinanceData } from "@/components/useFinanceData";
import { useAppHref } from "@/components/RepositoriesContext";
import { DataError } from "@/components/DataError";
import { MonthPicker } from "@/components/MonthPicker";
import { SampleDataButton } from "@/components/SampleDataButton";
import { DataLocationNote } from "@/components/DataLocationNote";
import { CategoryDonut, IncomeExpenseChart, Rule503020View } from "@/components/charts";
import { MonthClosedSeal } from "@/components/Brand";
import { Icon } from "@/components/Icons";
import { Bar, CategoryChip, Kpi, TxRow, isUnclassified } from "@/components/ui";
import { detectRecurrences } from "@/lib/categorization/recurrence";
import { isNeutral } from "@/lib/categorization/taxonomy";
import {
  DEFAULT_TARGETS,
  costOfLiving,
  monthlyCashFlow,
  projectMonth,
  rule503020,
  savingsBand,
  savingsRate,
  spendingByCategory,
  summarizeMonth,
} from "@/lib/metrics";
import { emergencyReservePlan } from "@/lib/goals";
import { invoices, nextInvoices } from "@/lib/metrics/fatura";
import {
  formatBRL,
  formatBRLCompact,
  formatDateShort,
  formatDelta,
  formatMonth,
  formatMonthShort,
  formatPercent,
  formatSignedBRL,
} from "@/lib/format/brl";

const BAND = {
  negativa: { cls: "cr", label: "Negativa" },
  atencao: { cls: "at", label: "Atenção" },
  bom: { cls: "ok", label: "Boa" },
  otimo: { cls: "ok", label: "Ótima" },
} as const;

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function prevMonthOf(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default function DashboardPage() {
  const { loading, error, readOnly, transactions, accounts, settings, months, month, setMonth } = useFinanceData();
  const href = useAppHref();

  const m = useMemo(() => {
    const summary = summarizeMonth(transactions, month);
    const prevMonth = prevMonthOf(month);
    const prev = months.includes(prevMonth) ? summarizeMonth(transactions, prevMonth) : null;
    const rate = savingsRate(summary);
    const recurrences = detectRecurrences(transactions);
    const last6 = months.filter((x) => x <= month).slice(-6);
    const reserve = (settings.reserveBalance ?? 0) + accounts.filter((a) => a.ehReserva).reduce((s, a) => s + (a.saldo ?? 0), 0);
    const cv = costOfLiving(transactions, month, 6);
    const monthTx = transactions.filter((t) => t.date.startsWith(month));
    const byCategory = spendingByCategory(transactions, month);
    return {
      summary,
      prev,
      prevMonth,
      rate,
      band: savingsBand(rate),
      flow: monthlyCashFlow(transactions, last6),
      byCategory,
      categoryTotal: byCategory.reduce((s, c) => s + c.total, 0),
      rule: rule503020(transactions, month, settings.targets ?? DEFAULT_TARGETS),
      projection: projectMonth(transactions, month, todayIso(), recurrences),
      subscriptions: recurrences.filter((r) => r.isSubscription),
      fixed: recurrences.filter((r) => !r.isSubscription && r.averageAmount < 0),
      reserve: emergencyReservePlan(reserve, cv, settings.reserveTargetMonths),
      monthCount: monthTx.length,
      pendingMonth: monthTx.filter((t) => t.categorySource === "fallback" || isUnclassified(t.categoryId)).length,
      recent: monthTx.slice(0, 7),
      faturas: nextInvoices(invoices(transactions, accounts, todayIso())),
    };
  }, [transactions, accounts, settings, months, month]);

  if (loading) return <p className="muted">Carregando…</p>;
  if (error) return <DataError message={error} />;

  if (!transactions.length && readOnly) {
    return (
      <div className="card empty stack">
        <h1>Sem lançamentos ainda</h1>
        <p className="muted">Este cliente ainda não lançou gastos nem entradas. Os indicadores aparecem assim que houver lançamentos.</p>
      </div>
    );
  }

  if (!transactions.length) {
    return (
      <>
      <AtalhoBanner />
      <div className="card empty stack">
        <h1>Bem-vindo ao No Centavo</h1>
        <p className="muted">Anote gastos e entradas e veja para onde vai seu dinheiro.</p>
        <div className="row-wrap">
          <Link href="/lancar" className="btn btn-p"><Icon name="plus" />Lançar primeiro gasto</Link>
          <SampleDataButton />
        </div>
        <DataLocationNote />
      </div>
      </>
    );
  }

  const s = m.summary;
  const subsMonthly = -m.subscriptions.reduce((acc, r) => acc + r.averageAmount, 0);
  const incomeDelta = m.prev && m.prev.income > 0 ? s.income / m.prev.income - 1 : null;
  const expenseDelta = m.prev && m.prev.expenses > 0 ? s.expenses / m.prev.expenses - 1 : null;
  const closed = m.monthCount > 0 && m.pendingMonth === 0 && month < todayIso().slice(0, 7);
  const p = m.projection;
  const r = m.reserve;

  return (
    <div>
      <div className="head">
        <div>
          <div className="eyebrow">Resumo de {formatMonth(month)}</div>
          <div className="title-row" style={{ marginTop: 4 }}>
            <h1>Painel</h1>
            {closed && <MonthClosedSeal />}
          </div>
        </div>
        <div className="head-actions">
          <MonthPicker months={months} value={month} onChange={setMonth} />
          {!readOnly && <Link href="/lancar" className="btn btn-p btn-sm"><Icon name="plus" />Lançar</Link>}
        </div>
      </div>

      {!readOnly && <AtalhoBanner />}

      {m.pendingMonth > 0 && (
        <div className="alert at" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div>
            <strong>{m.pendingMonth} lançamento{m.pendingMonth > 1 ? "s" : ""} a classificar em {formatMonth(month)}</strong>
          </div>
          {!readOnly && <Link href="/revisao" className="btn btn-s btn-sm">Revisar agora</Link>}
        </div>
      )}

      <section className="grid g4" aria-label="Indicadores do mês">
        <Kpi
          hero
          label="Saldo do mês"
          value={formatBRLCompact(s.cashFlow)}
          title={formatBRL(s.cashFlow)}
        />
        <Kpi
          label="Receitas"
          value={formatBRLCompact(s.income)}
          title={formatBRL(s.income)}
          delta={
            incomeDelta !== null ? (
              <>
                <span className={incomeDelta >= 0 ? "pos" : "neg"}>{formatDelta(incomeDelta)}</span>
                <span className="sub">vs. {formatMonthShort(m.prevMonth).slice(0, 3)}</span>
              </>
            ) : (
              <span className="sub">Sem mês anterior</span>
            )
          }
        />
        <Kpi
          label="Despesas"
          value={formatBRLCompact(s.expenses)}
          title={formatBRL(s.expenses)}
          delta={
            <>
              {expenseDelta !== null && <span className="muted">{formatDelta(expenseDelta)}</span>}
              {p.daysRemaining > 0 && <span className="sub">Projeção: {formatBRLCompact(p.projected)}</span>}
            </>
          }
        />
        <Kpi
          label="Taxa de poupança"
          value={formatPercent(m.rate)}
          valueClass={m.rate !== null && m.rate < 0 ? "neg" : ""}
          delta={
            <>
              {m.band && <span className={`pill sm ${BAND[m.band].cls}`}>{BAND[m.band].label}</span>}
              <span className="sub">meta ≥ 20%</span>
            </>
          }
        />
      </section>

      {m.faturas.length > 0 && (
        <div className="card mt">
          <div className="card-h">
            <h2>Faturas do cartão</h2>
            <span className="num" style={{ fontWeight: 600 }}>{formatBRLCompact(m.faturas.reduce((a, f) => a + f.total, 0))}</span>
          </div>
          {m.faturas.map((f) => (
            <div key={`${f.accountId}-${f.month}`} className="fatura-row">
              <span className="fatura-ic"><Icon name="card" /></span>
              <div style={{ minWidth: 0 }}>
                <div className="t ellipsis">{f.nome}</div>
                <div className="sub">vence {formatDateShort(f.due)} · {f.status === "aberta" ? "aberta" : "fechada"}</div>
              </div>
              <span className="v">{formatBRL(f.total)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid g3 mt">
        <div className="stack">
          <div className="card">
            <div className="card-h">
              <h2>{p.daysRemaining > 0 ? "Projeção do mês" : "Fechamento do mês"}</h2>
              <span className="sub">{p.daysRemaining > 0 ? `${p.daysRemaining} dias restantes` : "mês encerrado"}</span>
            </div>
            <div className="grid g2" style={{ gap: 12 }}>
              <div>
                <div className="sub">Gasto previsto</div>
                <div className="stat">{formatBRLCompact(p.projected)}</div>
              </div>
              <div>
                <div className="sub">Sobra para investir</div>
                <div className={`stat ${s.available < 0 ? "neg" : ""}`}>{formatBRLCompact(s.available)}</div>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Bar value={p.projected > 0 ? p.realized / p.projected : 0} label="Realizado sobre o projetado" />
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <span className="sub">Realizado {formatBRLCompact(p.realized)}</span>
              <span className="sub">A vencer {formatBRLCompact(p.pendingRecurring)}</span>
            </div>
          </div>

          <div className="card">
            <div className="card-h">
              <h2>Receitas × despesas</h2>
              <span className="sub">{m.flow.length === 1 ? "este mês" : `últimos ${m.flow.length} meses`}</span>
            </div>
            <IncomeExpenseChart data={m.flow} selected={month} />
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-h">
              <h2>50/30/20</h2>
              <span className="sub">% da receita</span>
            </div>
            <Rule503020View data={m.rule} />
          </div>
          <div className="card">
            <div className="card-h">
              <h2>Por categoria</h2>
              {m.pendingMonth > 0 && !readOnly && <Link href="/revisao" className="btn btn-g btn-sm">{m.pendingMonth} a classificar</Link>}
            </div>
            <CategoryDonut data={m.byCategory} total={m.categoryTotal} />
          </div>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="card">
          <div className="card-h">
            <h2>Assinaturas e recorrentes</h2>
            {subsMonthly > 0 && (
              <span className="num" style={{ fontWeight: 600 }}>
                {formatBRLCompact(subsMonthly)}<span className="sub">/mês</span>
              </span>
            )}
          </div>
          {m.subscriptions.length === 0 && m.fixed.length === 0 ? (
            <p className="muted">Nada recorrente ainda.</p>
          ) : (
            <>
              {m.subscriptions.filter((x) => x.priceIncrease).slice(0, 2).map((x) => (
                <div className="alert at" key={`inc-${x.merchantKey}`} style={{ marginBottom: 8 }}>
                  <Icon name="alert" />
                  <div>
                    <strong>{x.merchant} subiu {formatPercent(x.priceIncrease)}</strong>
                  </div>
                </div>
              ))}
              <div>
                {[...m.subscriptions, ...m.fixed].slice(0, 8).map((x) => (
                  <TxRow
                    key={x.merchantKey}
                    categoryId={x.categoryId}
                    title={x.merchant}
                    meta={
                      <>
                        <span>{x.isSubscription ? "Assinatura" : "Conta fixa"}</span>
                        <span>· próxima {formatDateShort(x.nextDate)}</span>
                      </>
                    }
                    value={formatBRL(-x.averageAmount)}
                  />
                ))}
                {m.subscriptions.length + m.fixed.length > 8 && (
                  <p className="sub" style={{ margin: "8px 0 0" }}>
                    e mais {m.subscriptions.length + m.fixed.length - 8} recorrente(s) · <Link href={href("/cronograma")}>ver no cronograma</Link>
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="card">
          <div className="card-h">
            <h2>Últimas transações</h2>
            <Link href={href("/transacoes")} className="btn btn-g btn-sm">Ver todas</Link>
          </div>
          {m.recent.length === 0 ? (
            <p className="muted">Nenhum lançamento em {formatMonth(month)}.</p>
          ) : (
            m.recent.map((t) => (
              <TxRow
                key={t.id}
                categoryId={t.categoryId}
                title={t.merchant}
                meta={
                  <>
                    <CategoryChip categoryId={t.categoryId} />
                    <span>{formatDateShort(t.date)}</span>
                  </>
                }
                value={formatSignedBRL(t.amount)}
                valueClass={isNeutral(t.categoryId) ? "neutral" : t.amount > 0 ? "pos" : ""}
              />
            ))
          )}
        </div>
      </div>

      <div className="card mt">
        <div className="row" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2>Reserva de emergência</h2>
            <div className="sub" style={{ marginTop: 2 }}>
              {r.status === "sem_dados"
                ? "Lance seus gastos para calcular o custo de vida."
                : r.status === "completa"
                  ? `Meta de ${r.targetMonths} meses atingida: ${formatBRLCompact(r.balance)}`
                  : `${(r.monthsCovered ?? 0).toLocaleString("pt-BR")} de ${r.targetMonths} meses · faltam ${formatBRLCompact(r.remaining)}`}
            </div>
            {r.status !== "sem_dados" && (
              <div style={{ marginTop: 10, maxWidth: 520 }}>
                <Bar value={r.progress} className="acc" label="Progresso da reserva de emergência" />
              </div>
            )}
          </div>
          <Link href={href("/metas")} className="btn btn-s btn-sm">Ver metas</Link>
        </div>
      </div>
    </div>
  );
}
