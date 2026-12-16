"use client";

import { formatMonth } from "@/lib/format/brl";

export function MonthPicker({ months, value, onChange }: { months: string[]; value: string; onChange: (m: string) => void }) {
  const list = months.includes(value) ? months : [...months, value].sort();
  const idx = list.indexOf(value);
  return (
    <div className="row" role="group" aria-label="Mês de competência">
      <button type="button" className="btn btn-sm" disabled={idx <= 0} onClick={() => onChange(list[idx - 1])} aria-label="Mês anterior">
        ‹
      </button>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Selecionar mês">
        {list.map((m) => (
          <option key={m} value={m}>
            {formatMonth(m)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-sm"
        disabled={idx >= list.length - 1}
        onClick={() => onChange(list[idx + 1])}
        aria-label="Próximo mês"
      >
        ›
      </button>
    </div>
  );
}
