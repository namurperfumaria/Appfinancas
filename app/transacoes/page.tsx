"use client";

import { useMemo, useState } from "react";
import { categoryLabel, getSubcategoria, isNeutral } from "@/lib/categorization/taxonomy";
import { correctCategory } from "@/lib/services/finance";
import { formatBRL, formatDate } from "@/lib/format/brl";
import { stripAccents } from "@/lib/categorization/normalize";
import { CategorySelect } from "@/components/CategorySelect";
import { MonthPicker } from "@/components/MonthPicker";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";

const PAGE = 100;

export default function TransactionsPage() {
  const { loading, transactions, accounts, months, month, setMonth } = useFinanceData();
  const [allMonths, setAllMonths] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [kind, setKind] = useState<"" | "entradas" | "saidas">("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<string | null>(null);

  const accName = useMemo(() => new Map(accounts.map((a) => [a.id, a.nome])), [accounts]);

  const filtered = useMemo(() => {
    const query = stripAccents(q).toUpperCase().trim();
    return transactions.filter((t) => {
      if (!allMonths && !t.date.startsWith(month)) return false;
      if (accountId && t.accountId !== accountId) return false;
      if (categoryId && t.categoryId !== categoryId && !t.categoryId.startsWith(categoryId + ".")) return false;
      if (kind === "entradas" && t.amount <= 0) return false;
      if (kind === "saidas" && t.amount >= 0) return false;
      if (query && !`${t.normalizedDescription} ${stripAccents(t.merchant).toUpperCase()}`.includes(query)) return false;
      return true;
    });
  }, [transactions, allMonths, month, accountId, categoryId, kind, q]);

  const totals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const t of filtered) {
      if (isNeutral(t.categoryId)) continue;
      if (t.amount > 0) inflow += t.amount;
      else outflow += t.amount;
    }
    return { inflow, outflow };
  }, [filtered]);

  if (loading) return <p className="muted">Carregando…</p>;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Transações</h1>
          <p className="muted">
            {filtered.length} lançamento(s) · entradas <span className="pos num">{formatBRL(totals.inflow)}</span> · saídas{" "}
            <span className="neg num">{formatBRL(totals.outflow)}</span> <span className="small">(sem transferências/fatura)</span>
          </p>
        </div>
        {!allMonths && <MonthPicker months={months} value={month} onChange={setMonth} />}
      </div>

      <div className="card row" style={{ gap: 12, alignItems: "end" }}>
        <label className="field">
          Buscar
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: ifood, netflix" />
        </label>
        <label className="field">
          Conta
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Todas as contas</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.nome}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Categoria
          <CategorySelect value={categoryId} onChange={setCategoryId} includeAll />
        </label>
        <label className="field">
          Tipo
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="">Entradas e saídas</option>
            <option value="entradas">Só entradas</option>
            <option value="saidas">Só saídas</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={allMonths} onChange={(e) => setAllMonths(e.target.checked)} />
          Todos os meses
        </label>
      </div>

      <div className="card table-wrap">
        {filtered.length === 0 ? (
          <p className="muted empty">Nenhum lançamento encontrado com esses filtros.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Categoria</th>
                <th>Conta</th>
                <th className="right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((t) => {
                const sub = getSubcategoria(t.categoryId);
                return (
                  <tr key={t.id}>
                    <td className="num">{formatDate(t.date)}</td>
                    <td>
                      <strong>{t.merchant}</strong> {t.recurring && <span className="badge" title="Recorrente">↻</span>}
                      <div className="kpi-sub">{t.description}</div>
                    </td>
                    <td>
                      {editing === t.id ? (
                        <CategorySelect
                          value={t.categoryId}
                          label={`Categoria de ${t.merchant}`}
                          onChange={async (id) => {
                            await correctCategory(t.id, id, false);
                            setEditing(null);
                            notifyDataChanged();
                          }}
                        />
                      ) : (
                        <button type="button" className="btn btn-sm" onClick={() => setEditing(t.id)} title="Alterar categoria">
                          <i className="dot" style={{ background: sub.cor }} /> {categoryLabel(t.categoryId)}
                        </button>
                      )}
                    </td>
                    <td className="small muted">{accName.get(t.accountId) ?? "—"}</td>
                    <td className={`right num ${isNeutral(t.categoryId) ? "muted" : t.amount < 0 ? "neg" : "pos"}`}>{formatBRL(t.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {filtered.length > limit && (
          <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE)}>
              Mostrar mais ({filtered.length - limit} restantes)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
