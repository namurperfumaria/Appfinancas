"use client";

import { formatMonth } from "@/lib/format/brl";
import { Icon } from "./Icons";

export function MonthPicker({ months, value, onChange }: { months: string[]; value: string; onChange: (m: string) => void }) {
  const list = months.includes(value) ? months : [...months, value].sort();
  const idx = list.indexOf(value);
  return (
    <div className="row-wrap" role="group" aria-label="Mês de competência" style={{ flexWrap: "nowrap", gap: 4 }}>
      <button type="button" className="icon-btn" style={{ width: 36, height: 36 }} disabled={idx <= 0} onClick={() => onChange(list[idx - 1])} aria-label="Mês anterior">
        <Icon name="chevL" />
      </button>
      <select className="input-sm" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Selecionar mês">
        {list.map((m) => (
          <option key={m} value={m}>
            {formatMonth(m)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="icon-btn"
        style={{ width: 36, height: 36 }}
        disabled={idx >= list.length - 1}
        onClick={() => onChange(list[idx + 1])}
        aria-label="Próximo mês"
      >
        <Icon name="chevR" />
      </button>
    </div>
  );
}
