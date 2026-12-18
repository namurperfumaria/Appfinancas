import type { CSSProperties, ReactNode } from "react";
import { getSubcategoria } from "@/lib/categorization/taxonomy";

/** Estilo com a cor da categoria (consumida por .cat → --cv, clareada no escuro). */
export function catStyle(categoryId: string): CSSProperties {
  return { ["--cat" as string]: getSubcategoria(categoryId).cor } as CSSProperties;
}

export function isUnclassified(categoryId: string) {
  return getSubcategoria(categoryId).categoriaId === "a_classificar";
}

/** Nome curto da categoria para chips: subcategoria (ou "A classificar"). */
export function chipLabel(categoryId: string) {
  const s = getSubcategoria(categoryId);
  return s.categoriaId === "a_classificar" ? "A classificar" : s.nome;
}

/** Chip de categoria: ponto colorido + nome; "A classificar" com borda tracejada. */
export function CategoryChip({ categoryId, onClick, title }: { categoryId: string; onClick?: () => void; title?: string }) {
  const s = getSubcategoria(categoryId);
  const cls = `chip cat${isUnclassified(categoryId) ? " dash" : ""}`;
  const t = title ?? (s.categoriaId === "a_classificar" ? "A classificar" : `${s.categoriaNome} › ${s.nome}`);
  const inner = (
    <>
      <span className="dot" aria-hidden />
      <span>{chipLabel(categoryId)}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={cls} style={catStyle(categoryId)} onClick={onClick} title={`${t} — alterar`}>
      {inner}
    </button>
  ) : (
    <span className={cls} style={catStyle(categoryId)} title={t}>
      {inner}
    </span>
  );
}

/** Linha de transação (56 px): ícone da categoria · nome + detalhes · valor completo à direita. */
export function TxRow({ categoryId, title, meta, value, valueClass = "", onClick }: { categoryId: string; title: ReactNode; meta?: ReactNode; value: ReactNode; valueClass?: string; onClick?: () => void }) {
  const initial = typeof title === "string" ? title.trim().charAt(0).toUpperCase() : "•";
  return (
    <div
      className={`tx cat${onClick ? " tx-click" : ""}`}
      style={catStyle(categoryId)}
      onClick={onClick}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" && e.target === e.currentTarget) onClick(); } : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="ic" aria-hidden>{initial}</div>
      <div style={{ minWidth: 0 }}>
        <div className="t">{title}</div>
        {meta && <div className="meta sub">{meta}</div>}
      </div>
      <div className={`val ${valueClass}`}>{value}</div>
    </div>
  );
}

/** Card de KPI: rótulo → valor (compacto) → delta/observação. */
export function Kpi({ label, value, delta, hero, valueClass = "", title }: { label: string; value: ReactNode; delta?: ReactNode; hero?: boolean; valueClass?: string; title?: string }) {
  return (
    <div className={`card kpi${hero ? " hero" : ""}`}>
      <div className="label">{label}</div>
      <div className={`value ${valueClass}`} title={title}>{value}</div>
      {delta && <div className="delta">{delta}</div>}
    </div>
  );
}

/** Barra de progresso/orçamento (trilho 8 px). */
export function Bar({ value, color, mark, className = "", label }: { value: number; color?: string; mark?: number; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={`bar ${className}`} role={label ? "progressbar" : undefined} aria-label={label} aria-valuenow={label ? Math.round(pct) : undefined} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined}>
      <i style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }} />
      {mark !== undefined && <span className="mark" style={{ left: `calc(${Math.min(1, mark) * 100}% - 1px)` }} aria-hidden />}
    </div>
  );
}
