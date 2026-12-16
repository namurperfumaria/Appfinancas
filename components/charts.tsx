"use client";

import type { CategorySpend, MonthSummary, Rule503020 } from "@/lib/metrics";
import { formatBRL, formatBRLCompact, formatMonthShort, formatPercent } from "@/lib/format/brl";

/** Barras agrupadas receitas x despesas por mês (um eixo, valores em R$). */
export function IncomeExpenseChart({ data }: { data: MonthSummary[] }) {
  if (!data.length) return <p className="muted">Sem dados.</p>;
  const W = 560;
  const H = 220;
  const pad = { top: 12, right: 8, bottom: 26, left: 64 };
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expenses]));
  const niceMax = niceCeil(max);
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const group = innerW / data.length;
  const barW = Math.min(28, (group - 12) / 2);
  const y = (v: number) => pad.top + innerH - (Math.max(0, v) / niceMax) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  return (
    <figure style={{ margin: 0 }}>
      <div className="legend" style={{ marginBottom: 8 }}>
        <span><i className="dot" style={{ background: "var(--color-income)" }} /> Receitas</span>
        <span><i className="dot" style={{ background: "var(--color-expense)" }} /> Despesas</span>
      </div>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Receitas e despesas por mês">
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} />
            <text x={pad.left - 6} y={y(t) + 4} textAnchor="end">{formatBRLCompact(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.left + group * i + group / 2;
          return (
            <g key={d.month}>
              <rect className="bar-income" x={cx - barW - 1} y={y(d.income)} width={barW} height={pad.top + innerH - y(d.income)} rx={3}>
                <title>{`${formatMonthShort(d.month)} · Receitas ${formatBRL(d.income)}`}</title>
              </rect>
              <rect className="bar-expense" x={cx + 1} y={y(d.expenses)} width={barW} height={pad.top + innerH - y(d.expenses)} rx={3}>
                <title>{`${formatMonthShort(d.month)} · Despesas ${formatBRL(d.expenses)}`}</title>
              </rect>
              <text x={cx} y={H - 8} textAnchor="middle">{formatMonthShort(d.month)}</text>
            </g>
          );
        })}
      </svg>
      <details className="small">
        <summary className="muted">Ver tabela</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Mês</th><th className="right">Receitas</th><th className="right">Despesas</th><th className="right">Fluxo</th></tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.month}>
                  <td>{formatMonthShort(d.month)}</td>
                  <td className="right num">{formatBRL(d.income)}</td>
                  <td className="right num">{formatBRL(d.expenses)}</td>
                  <td className={`right num ${d.cashFlow < 0 ? "neg" : ""}`}>{formatBRL(d.cashFlow)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function niceCeil(v: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  return (steps.find((x) => f <= x) ?? 10) * exp;
}

/** Gastos por categoria: barras horizontais com nome e valor em texto (cor só identifica). */
export function CategoryBars({ data, limit = 8 }: { data: CategorySpend[]; limit?: number }) {
  if (!data.length) return <p className="muted">Nenhuma despesa no mês.</p>;
  const top = data.slice(0, limit);
  const rest = data.slice(limit);
  const rows = rest.length
    ? [...top, { categoryId: "outros", nome: "Outros", cor: "var(--color-neutral)", total: rest.reduce((s, r) => s + r.total, 0), share: rest.reduce((s, r) => s + r.share, 0) }]
    : top;
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <div>
      {rows.map((r) => (
        <div className="hbar" key={r.categoryId} title={`${r.nome}: ${formatBRL(r.total)} (${formatPercent(r.share)})`}>
          <span className="row" style={{ flexWrap: "nowrap", minWidth: 0 }}>
            <i className="dot" style={{ background: r.cor }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nome}</span>
          </span>
          <span className="hbar-track">
            <span className="hbar-fill" style={{ display: "block", width: `${(r.total / max) * 100}%`, background: r.cor }} />
          </span>
          <span className="num small">
            {formatBRL(r.total)} <span className="muted">· {formatPercent(r.share)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Medidores 50/30/20 com marcador da meta. */
export function Rule503020View({ data }: { data: Rule503020 }) {
  if (data.income <= 0) return <p className="muted">Sem receitas no mês para calcular o 50/30/20.</p>;
  const items = [
    { key: "necessidades" as const, label: "Necessidades", value: data.necessidades, hint: "até" },
    { key: "desejos" as const, label: "Desejos", value: data.desejos, hint: "até" },
    { key: "poupanca" as const, label: "Poupança (aportes + sobra)", value: data.poupanca, hint: "no mínimo" },
  ];
  return (
    <div className="stack" style={{ gap: 14 }}>
      {items.map((it) => {
        const pct = data.pct[it.key] ?? 0;
        const target = data.targets[it.key];
        const ok = data.ok?.[it.key];
        return (
          <div key={it.key}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong className="small">{it.label}</strong>
              <span className="small num">
                {formatPercent(pct)} · {formatBRL(it.value)}{" "}
                <span className={`badge ${ok ? "badge-good" : "badge-warning"}`}>
                  {ok ? "✓ dentro da meta" : "! fora da meta"}
                </span>
              </span>
            </div>
            <div className="meter" title={`Meta: ${it.hint} ${formatPercent(target)}`}>
              <div className="meter-fill" style={{ width: `${Math.max(0, Math.min(1, pct)) * 100}%`, background: ok ? "var(--color-good)" : "var(--color-warning)" }} />
              <div className="meter-target" style={{ left: `${target * 100}%` }} aria-hidden />
            </div>
            <div className="kpi-sub">Meta: {it.hint} {formatPercent(target)} da receita</div>
          </div>
        );
      })}
    </div>
  );
}
