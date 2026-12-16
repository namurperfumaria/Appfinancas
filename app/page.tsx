"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useFinanceData } from "@/components/useFinanceData";
import { MonthPicker } from "@/components/MonthPicker";
import { SampleDataButton } from "@/components/SampleDataButton";
import { CategoryBars, IncomeExpenseChart, Rule503020View } from "@/components/charts";
import { detectRecurrences } from "@/lib/categorization/recurrence";
import { categoryLabel } from "@/lib/categorization/taxonomy";
import {
  DEFAULT_TARGETS,
  costOfLiving,
  emergencyReserveMonths,
  monthlyCashFlow,
  projectMonth,
  rule503020,
  savingsBand,
  savingsRate,
  spendingByCategory,
  summarizeMonth,
} from "@/lib/metrics";
import { formatBRL, formatBRLCompact, formatDate, formatMonth, formatPercent } from "@/lib/format/brl";

const BAND_LABEL = { negativa: "Negativa", atencao: "Atenção", bom: "Bom", otimo: "Ótimo" } as const;
const BAND_CLASS = { negativa: "badge-critical", atencao: "badge-warning", bom: "badge-good", otimo: "badge-good" } as const;

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function DashboardPage() {
  const { loading, transactions, accounts, settings, months, month, setMonth } = useFinanceData();

  const m = useMemo(() => {
    const summary = summarizeMonth(transactions, month);
    const rate = savingsRate(summary);
    const recurrences = detectRecurrences(transactions);
    const last6 = months.filter((x) => x <= month).slice(-6);
    const reserve = (settings.reserveBalance ?? 0) + accounts.filter((a) => a.ehReserva).reduce((s, a) => s + (a.saldo ?? 0), 0);
    const cv = costOfLiving(transactions, month, 6);
    return {
      summary,
      rate,
      band: savingsBand(rate),
      flow: monthlyCashFlow(transactions, last6),
      byCategory: spendingByCategory(transactions, month),
      rule: rule503020(transactions, month, settings.targets ?? DEFAULT_TARGETS),
      projection: projectMonth(transactions, month, todayIso(), recurrences),
      subscriptions: recurrences.filter((r) => r.isSubscription),
      fixed: recurrences.filter((r) => !r.isSubscription && r.averageAmount < 0),
      reserve,
      cv,
      reserveMonths: emergencyReserveMonths(reserve, cv),
      pendingReview: transactions.filter((t) => t.categorySource === "fallback").length,
    };
  }, [transactions, accounts, settings, months, month]);

  if (loading) return <p className="muted">Carregando…</p>;

  if (!transactions.length) {
    return (
      <div className="card empty stack" style={{ alignItems: "center" }}>
        <h1>Bem-vindo ao App Finanças</h1>
        <p className="muted">Importe um extrato OFX ou CSV do seu banco para ver para onde vai o seu dinheiro.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <Link href="/importar" className="btn btn-primary">Importar extrato</Link>
          <SampleDataButton />
        </div>
        <p className="small muted">Seus dados ficam apenas neste navegador.</p>
      </div>
    );
  }

  const subsMonthly = -m.subscriptions.reduce((s, r) => s + r.averageAmount, 0);
  const s = m.summary;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Painel</h1>
          <p className="muted">Resumo de {formatMonth(month)}</p>
        </div>
        <MonthPicker months={months} value={month} onChange={setMonth} />
      </div>

      {m.pendingReview > 0 && (
        <div className="alert row" style={{ justifyContent: "space-between" }}>
          <span>{m.pendingReview} lançamento(s) aguardando categoria.</span>
          <Link href="/revisao" className="btn btn-sm">Revisar agora</Link>
        </div>
      )}

      <section className="grid grid-kpi" aria-label="Indicadores do mês">
        <div className="card">
          <div className="kpi-label">Receitas</div>
          <div className="kpi-value pos">{formatBRL(s.income)}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Despesas</div>
          <div className="kpi-value neg">{formatBRL(s.expenses)}</div>
          <div className="kpi-sub">Sem fatura, transferências e aportes</div>
        </div>
        <div className="card">
          <div className="kpi-label">Taxa de poupança</div>
          <div className="kpi-value">{formatPercent(m.rate)}</div>
          {m.band && <span className={`badge ${BAND_CLASS[m.band]}`}>{BAND_LABEL[m.band]}</span>}
        </div>
        <div className="card">
          <div className="kpi-label">Sobra para investir</div>
          <div className={`kpi-value ${s.available < 0 ? "neg" : ""}`}>{formatBRL(s.available)}</div>
          <div className="kpi-sub">Aportes no mês: {formatBRL(s.investments)}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Projeção de despesas do mês</div>
          <div className="kpi-value">{formatBRLCompact(m.projection.projected)}</div>
          <div className="kpi-sub">
            {m.projection.daysRemaining > 0
              ? `${formatBRL(m.projection.pendingRecurring)} em recorrentes a vencer · ${m.projection.daysRemaining} dias restantes`
              : "Mês encerrado"}
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Reserva de emergência</div>
          <div className="kpi-value">{m.reserveMonths === null ? "—" : `${m.reserveMonths.toLocaleString("pt-BR")} meses`}</div>
          <div className="kpi-sub">
            {formatBRL(m.reserve)} ÷ custo de vida {formatBRL(m.cv)} ·{" "}
            <Link href="/importar#configuracoes">ajustar</Link>
          </div>
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h2>Receitas x despesas</h2>
          <IncomeExpenseChart data={m.flow} />
        </div>
        <div className="card">
          <h2>Gastos por categoria</h2>
          <CategoryBars data={m.byCategory} />
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h2>Regra 50/30/20</h2>
          <Rule503020View data={m.rule} />
        </div>
        <div className="card">
          <h2>Assinaturas e recorrentes</h2>
          {m.subscriptions.length === 0 && m.fixed.length === 0 ? (
            <p className="muted">Nenhuma recorrência detectada ainda (precisa de 2+ meses de extrato).</p>
          ) : (
            <>
              {m.subscriptions.length > 0 && (
                <p className="small">
                  Assinaturas: <strong className="num">{formatBRL(subsMonthly)}/mês</strong> ·{" "}
                  <strong className="num">{formatBRL(subsMonthly * 12)}/ano</strong>
                </p>
              )}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Estabelecimento</th><th>Próxima</th><th className="right">Valor médio</th></tr>
                  </thead>
                  <tbody>
                    {[...m.subscriptions, ...m.fixed].map((r) => (
                      <tr key={r.merchantKey}>
                        <td>
                          {r.merchant}{" "}
                          {r.isSubscription && <span className="badge">assinatura</span>}{" "}
                          {r.priceIncrease && (
                            <span className="badge badge-warning" title="A última cobrança veio mais cara que a média anterior">
                              ↑ {formatPercent(r.priceIncrease)}
                            </span>
                          )}
                          <div className="kpi-sub">{categoryLabel(r.categoryId)}</div>
                        </td>
                        <td className="num">{formatDate(r.nextDate)}</td>
                        <td className="right num">{formatBRL(-r.averageAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
