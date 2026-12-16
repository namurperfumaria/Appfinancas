"use client";

import { useMemo, useState } from "react";
import type { Transaction } from "@/lib/domain/types";
import { categoryLabel } from "@/lib/categorization/taxonomy";
import { correctCategory } from "@/lib/services/finance";
import { formatBRL, formatDate } from "@/lib/format/brl";
import { CategorySelect } from "@/components/CategorySelect";
import { MonthPicker } from "@/components/MonthPicker";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";

interface Group {
  key: string;
  merchant: string;
  direction: "credito" | "debito";
  categoryId: string;
  source: Transaction["categorySource"];
  txs: Transaction[];
  total: number;
}

const SOURCE_LABEL: Record<Transaction["categorySource"], string> = {
  usuario: "regra sua",
  regra: "automática",
  heuristica: "sugestão",
  manual: "editada",
  fallback: "sem regra",
};

export default function ReviewPage() {
  const { loading, transactions, months, month, setMonth } = useFinanceData();
  const [scope, setScope] = useState<"pendentes" | "mes">("pendentes");

  const groups = useMemo(() => {
    const base =
      scope === "pendentes"
        ? transactions.filter((t) => t.categorySource === "fallback" || t.categorySource === "heuristica")
        : transactions.filter((t) => t.date.startsWith(month));
    const map = new Map<string, Group>();
    for (const t of base) {
      const direction = t.amount < 0 ? "debito" : "credito";
      const key = `${t.merchantKey}|${direction}|${t.categoryId}`;
      const g = map.get(key) ?? { key, merchant: t.merchant, direction, categoryId: t.categoryId, source: t.categorySource, txs: [], total: 0 };
      g.txs.push(t);
      g.total += t.amount;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => {
      const rank = (g: Group) => (g.source === "fallback" ? 0 : g.source === "heuristica" ? 1 : 2);
      return rank(a) - rank(b) || Math.abs(b.total) - Math.abs(a.total);
    });
  }, [transactions, scope, month]);

  if (loading) return <p className="muted">Carregando…</p>;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Revisão de categorias</h1>
          <p className="muted">Corrija a categoria e marque “lembrar” para o app aprender com este estabelecimento.</p>
        </div>
        <div className="row">
          <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} aria-label="O que revisar">
            <option value="pendentes">Pendentes e sugestões</option>
            <option value="mes">Todos do mês</option>
          </select>
          {scope === "mes" && <MonthPicker months={months} value={month} onChange={setMonth} />}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="card empty">
          <p><strong>Tudo categorizado.</strong></p>
          <p className="muted">Nenhum lançamento pendente de revisão.</p>
        </div>
      ) : (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Estabelecimento</th>
                <th className="right">Total</th>
                <th>Categoria</th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <ReviewRow key={g.key} group={g} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ReviewRow({ group }: { group: Group }) {
  const [categoryId, setCategoryId] = useState(group.categoryId);
  const [remember, setRemember] = useState(true);
  const [saving, setSaving] = useState(false);
  const changed = categoryId !== group.categoryId;
  const sample = group.txs[0];

  const save = async () => {
    setSaving(true);
    if (remember) await correctCategory(sample.id, categoryId, true);
    else for (const t of group.txs) await correctCategory(t.id, categoryId, false);
    setSaving(false);
    notifyDataChanged();
  };

  return (
    <tr>
      <td>
        <strong>{group.merchant}</strong>{" "}
        <span className="badge">{SOURCE_LABEL[group.source]}</span>
        <div className="kpi-sub">
          {group.txs.length}× · ex.: {formatDate(sample.date)} — {sample.description}
        </div>
        <div className="kpi-sub">Atual: {categoryLabel(group.categoryId)}</div>
      </td>
      <td className={`right num ${group.total < 0 ? "neg" : "pos"}`}>{formatBRL(group.total)}</td>
      <td>
        <div className="stack" style={{ gap: 6 }}>
          <CategorySelect value={categoryId} onChange={setCategoryId} label={`Categoria de ${group.merchant}`} />
          <label className="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Lembrar para este estabelecimento
          </label>
        </div>
      </td>
      <td>
        <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={saving || (!changed && group.source !== "heuristica")}>
          {saving ? "Salvando…" : changed ? "Salvar" : "Confirmar"}
        </button>
      </td>
    </tr>
  );
}
