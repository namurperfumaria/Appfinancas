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
}: {
  value: string;
  onChange: (id: string) => void;
  id?: string;
  includeAll?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <select className={className} id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {includeAll && <option value="">Todas as categorias</option>}
      {CATEGORIAS.map((c) => (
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
