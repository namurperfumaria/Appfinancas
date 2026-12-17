"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Transaction } from "@/lib/domain/types";
import { correctCategory } from "@/lib/services/finance";
import { formatBRL, formatDateShort } from "@/lib/format/brl";
import { CategorySelect } from "@/components/CategorySelect";
import { MonthPicker } from "@/components/MonthPicker";
import { Icon } from "@/components/Icons";
import { CategoryChip } from "@/components/ui";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { DataError } from "@/components/DataError";

interface Group {
  key: string;
  merchant: string;
  direction: "credito" | "debito";
  categoryId: string;
  source: Transaction["categorySource"];
  txs: Transaction[];
  total: number;
}

const SOURCE: Record<Transaction["categorySource"], { label: string; cls: string }> = {
  usuario: { label: "regra sua", cls: "in" },
  regra: { label: "automática", cls: "ok" },
  heuristica: { label: "sugestão", cls: "at" },
  manual: { label: "editada", cls: "in" },
  fallback: { label: "sem regra", cls: "cr" },
};

export default function ReviewPage() {
  const { loading, error, transactions, months, month, setMonth } = useFinanceData();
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
  if (error) return <DataError message={error} />;

  const fallbackCount = transactions.filter((t) => t.categorySource === "fallback").length;
  const done = transactions.length - fallbackCount;

  return (
    <div className="narrow">
      <div className="head">
        <div>
          <div className="eyebrow">Revisão</div>
          <h1>Revisar categorias</h1>
          <p className="muted">Ordenadas pelo maior valor. Marque “lembrar” e o app aprende com o estabelecimento.</p>
        </div>
        <div className="head-actions">
          <div className="seg" role="group" aria-label="O que revisar">
            <button type="button" aria-pressed={scope === "pendentes"} onClick={() => setScope("pendentes")}>Pendentes</button>
            <button type="button" aria-pressed={scope === "mes"} onClick={() => setScope("mes")}>Todos do mês</button>
          </div>
          {scope === "mes" && <MonthPicker months={months} value={month} onChange={setMonth} />}
        </div>
      </div>

      {transactions.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="sub num">{done} de {transactions.length} lançamentos categorizados</span>
            <span className="sub num">{Math.round((done / transactions.length) * 100)}%</span>
          </div>
          <div className="progress"><i style={{ width: `${(done / transactions.length) * 100}%` }} /></div>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="card empty stack">
          <div><span className="pill ok" style={{ height: 32, padding: "0 14px" }}><Icon name="check" />Tudo classificado</span></div>
          <p className="muted">Nenhum lançamento pendente de revisão.</p>
          <div className="row-wrap"><Link href="/" className="btn btn-p">Ver painel</Link></div>
        </div>
      ) : (
        <div className="stack">
          {groups.map((g) => (
            <ReviewCard key={g.key} group={g} />
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewCard({ group }: { group: Group }) {
  const [categoryId, setCategoryId] = useState(group.categoryId);
  const [remember, setRemember] = useState(true);
  const [saving, setSaving] = useState(false);
  const changed = categoryId !== group.categoryId;
  const sample = group.txs[0];
  const src = SOURCE[group.source];

  const save = async () => {
    setSaving(true);
    if (remember) await correctCategory(sample.id, categoryId, true);
    else for (const t of group.txs) await correctCategory(t.id, categoryId, false);
    setSaving(false);
    notifyDataChanged();
  };

  return (
    <div className="card rev">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div className="mono">{sample.description}</div>
          <h3 style={{ marginTop: 2 }}>{group.merchant}</h3>
          <div className="sub">
            {group.txs.length > 1 ? `${group.txs.length} lançamentos · ` : ""}
            {formatDateShort(sample.date)} · {group.direction === "credito" ? "entrada" : "saída"}
          </div>
        </div>
        <div className={`num ${group.total > 0 ? "pos" : ""}`} style={{ fontWeight: 650, fontSize: 17 }}>
          {group.total > 0 ? "+" : ""}{formatBRL(group.total)}
        </div>
      </div>
      <div className="row-wrap">
        <span className="sub">Atual:</span>
        <CategoryChip categoryId={changed ? categoryId : group.categoryId} />
        {changed ? <span className="pill in sm">sua escolha</span> : <span className={`pill sm ${src.cls}`}>{src.label}</span>}
      </div>
      <label className="check" style={{ fontSize: 13 }}>
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <span>Sempre categorizar <strong>{group.merchant}</strong> assim</span>
      </label>
      <div className="acts">
        <CategorySelect className="input-sm" value={categoryId} onChange={setCategoryId} label={`Categoria de ${group.merchant}`} />
        <button type="button" className="btn btn-p btn-sm" onClick={save} disabled={saving || (!changed && group.source !== "heuristica")}>
          <Icon name="check" />
          {saving ? "Salvando…" : changed ? "Salvar" : "Confirmar"}
        </button>
      </div>
    </div>
  );
}
