"use client";

import { CATEGORIAS } from "@/lib/categorization/taxonomy";

/** Seletor agrupado por categoria raiz (dois níveis: categoria › subcategoria). */
export function CategorySelect({
  value,
  onChange,
  id,
  includeAll,
  label = "Categoria",
  className = "input",
  kind,
}: {
  value: string;
  onChange: (id: string) => void;
  id?: string;
  includeAll?: boolean;
  label?: string;
  className?: string;
  /** Lançamento manual: saída mostra despesas/investimentos; entrada mostra receitas. */
  kind?: "saida" | "entrada";
}) {
  const roots = CATEGORIAS.filter((c) => {
    if (!kind) return true;
    if (c.id === "a_classificar" || c.tipo === "transferencia") return true;
    return kind === "saida" ? c.tipo === "despesa" || c.tipo === "investimento" : c.tipo === "receita";
  });
  return (
    <select className={className} id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {includeAll && <option value="">Todas as categorias</option>}
      {roots.map((c) => (
        <optgroup key={c.id} label={c.nome}>
          {includeAll && c.subcategorias.length > 1 && <option value={c.id}>{c.nome} (todas)</option>}
          {c.subcategorias.map((s) => (
            <option key={s.id} value={s.id}>
              {c.id === "a_classificar" ? "A classificar" : s.nome}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
