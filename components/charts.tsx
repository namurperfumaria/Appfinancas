"use client";

import { useEffect, useRef, useState } from "react";
import type { CategorySpend, MonthSummary, Rule503020 } from "@/lib/metrics";
import { formatBRL, formatBRLCompact, formatCompactNumber, formatMonthShort, formatPercent } from "@/lib/format/brl";
import { Bar } from "./ui";

/**
 * Barras agrupadas receitas × despesas (até 6 meses). Receita = positivo, despesa = texto-2,
 * mês selecionado realçado e com valores compactos no topo (design system §5).
 */
/** Largura real do contêiner, para o SVG desenhar em pixels (texto sempre legível). */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function IncomeExpenseChart({ data, selected }: { data: MonthSummary[]; selected?: string }) {
  const [ref, W] = useWidth<HTMLElement>(340);
  if (!data.length) return <p className="muted">Sem dados.</p>;
  const H = 200;
  const pb = 22;
  const pt = 20;
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expenses])) * 1.08;
  const gw = W / data.length;
  const bw = Math.min(22, gw / 2 - 4);
  const h = (v: number) => ((H - pb - pt) * Math.max(0, v)) / max;
  const sel = selected ?? data[data.length - 1].month;
  return (
    <figure style={{ margin: 0 }} ref={ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Receitas e despesas por mês">
        {[0, 0.5, 1].map((f) => {
          const y = H - pb - (H - pb - pt) * f;
          return <line key={f} x1={0} x2={W} y1={y} y2={y} stroke="var(--cor-borda)" strokeWidth={1} />;
        })}
        {data.map((d, i) => {
          const x = gw * i + gw / 2;
          const current = d.month === sel;
          const op = current ? 1 : 0.55;
          const hR = h(d.income);
          const hD = h(d.expenses);
          return (
            <g key={d.month}>
              <rect x={x - bw - 1} y={H - pb - hR} width={bw} height={hR} rx={3} fill="var(--cor-positivo)" opacity={op}>
                <title>{`Receitas ${formatMonthShort(d.month)}: ${formatBRL(d.income)}`}</title>
              </rect>
              <rect x={x + 1} y={H - pb - hD} width={bw} height={hD} rx={3} fill="var(--cor-texto-2)" opacity={op}>
                <title>{`Despesas ${formatMonthShort(d.month)}: ${formatBRL(d.expenses)}`}</title>
              </rect>
              <text x={x} y={H - 6} textAnchor="middle" fontSize={11} fontWeight={current ? 700 : 500} fill={current ? "var(--cor-texto)" : "var(--cor-texto-3)"}>
                {formatMonthShort(d.month).slice(0, 3)}
              </text>
              {current && (
                <>
                  <text x={x - bw / 2 - 1} y={H - pb - hR - 5} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--cor-texto)">
                    {formatCompactNumber(d.income)}
                  </text>
                  <text x={x + bw / 2 + 1} y={H - pb - hD - 5} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--cor-texto)">
                    {formatCompactNumber(d.expenses)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <div className="legend-inline">
        <span className="sub"><span className="dot" style={{ background: "var(--cor-positivo)" }} /> Receitas</span>
        <span className="sub"><span className="dot" style={{ background: "var(--cor-texto-2)" }} /> Despesas</span>
      </div>
      <details className="data-table">
        <summary>Ver tabela</summary>
        <div className="table-wrap">
          <table className="tbl">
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

/** Donut por categoria: máx. 6 fatias (5 + "Outras"), total no centro, legenda com valor e %. */
export function CategoryDonut({ data, total }: { data: CategorySpend[]; total: number }) {
  if (!data.length || total <= 0) return <p className="muted">Nenhuma despesa no mês.</p>;
  const top = data.slice(0, 5);
  const rest = data.slice(5);
  const slices = rest.length
    ? [...top, { categoryId: "outras", nome: "Outras", cor: "var(--cor-texto-3)", total: rest.reduce((s, r) => s + r.total, 0), share: rest.reduce((s, r) => s + r.share, 0) }]
    : top;
  const r = 54;
  const C = 2 * Math.PI * r;
  const sum = slices.reduce((s, x) => s + Math.max(0, x.total), 0) || 1;
  let off = 0;
  return (
    <div className="donut-wrap">
      <svg className="chart" viewBox="0 0 140 140" role="img" aria-label={`Despesas por categoria, total ${formatBRL(total)}`}>
        <circle cx={70} cy={70} r={r} fill="none" stroke="var(--cor-superficie-2)" strokeWidth={16} />
        {slices.map((s) => {
          const len = (C * Math.max(0, s.total)) / sum;
          const gap = slices.length > 1 ? 1.5 : 0;
          const dash = Math.max(0, len - gap);
          const el = (
            <circle
              key={s.categoryId}
              className="cat"
              style={{ ["--cat" as string]: s.cor }}
              cx={70}
              cy={70}
              r={r}
              fill="none"
              stroke="var(--cv)"
              strokeWidth={16}
              strokeDasharray={`${dash.toFixed(2)} ${(C - dash).toFixed(2)}`}
              strokeDashoffset={(-off).toFixed(2)}
              transform="rotate(-90 70 70)"
            >
              <title>{`${s.nome}: ${formatBRL(s.total)}`}</title>
            </circle>
          );
          off += len;
          return el;
        })}
        <text x={70} y={64} textAnchor="middle" fontSize={10} fill="var(--cor-texto-3)" fontWeight={500}>Despesas</text>
        <text x={70} y={83} textAnchor="middle" fontSize={16} fill="var(--cor-texto)" fontWeight={700}>{formatBRLCompact(total)}</text>
      </svg>
      <ul className="legend">
        {slices.map((s) => (
          <li key={s.categoryId} className="cat" style={{ ["--cat" as string]: s.cor }}>
            <span className="dot" aria-hidden />
            <span>{s.nome}</span>
            <span className="num">{formatBRLCompact(s.total)}</span>
            <span className="num sub right">{formatPercent(s.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 50/30/20: barras com marcador da meta; texto com % e valor. */
export function Rule503020View({ data }: { data: Rule503020 }) {
  if (data.income <= 0) return <p className="muted">Sem receitas no mês para calcular o 50/30/20.</p>;
  const items = [
    { key: "necessidades" as const, label: "Necessidades", value: data.necessidades, hint: "até", color: "var(--cor-primaria)" },
    { key: "desejos" as const, label: "Desejos", value: data.desejos, hint: "até", color: "#EC4899" },
    { key: "poupanca" as const, label: "Poupança", value: data.poupanca, hint: "mín.", color: "var(--cor-positivo)" },
  ];
  return (
    <div className="stack">
      {items.map((it) => {
        const pct = data.pct[it.key] ?? 0;
        const target = data.targets[it.key];
        const ok = data.ok?.[it.key];
        const isMax = it.key !== "poupanca";
        // barra de orçamento: cor própria até 80% da meta, atenção 80–100%, negativo acima (só para "até")
        const ratio = target > 0 ? pct / target : 0;
        const color = isMax ? (ratio > 1 ? "var(--cor-negativo)" : ratio > 0.8 ? "var(--cor-atencao)" : it.color) : ok ? "var(--cor-positivo)" : "var(--cor-atencao)";
        return (
          <div key={it.key}>
            <div className="row">
              <span style={{ fontWeight: 550 }}>
                {it.label} <span className="sub">{it.hint} {formatPercent(target).replace(",0", "")}</span>
              </span>
              <span className="num" style={{ fontWeight: 600 }}>{formatPercent(pct)}</span>
            </div>
            <div style={{ marginTop: 6 }}>
              <Bar value={pct} color={color} mark={target} label={`${it.label}: ${formatPercent(pct)} da receita`} />
            </div>
            <div className="row" style={{ marginTop: 4 }}>
              <span className="sub num">{formatBRLCompact(it.value)}</span>
              <span className={`sub ${ok ? "pos" : "warn"}`}>{ok ? "dentro da meta" : "fora da meta"}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
