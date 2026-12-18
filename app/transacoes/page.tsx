"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { getSubcategoria, isNeutral } from "@/lib/categorization/taxonomy";
import { seriesSize } from "@/lib/services/manual";
import { TxEditor } from "@/components/TxEditor";
import { formatBRL, formatDayHeader, formatSignedBRL } from "@/lib/format/brl";
import { stripAccents } from "@/lib/categorization/normalize";
import { CategorySelect } from "@/components/CategorySelect";
import { MonthPicker } from "@/components/MonthPicker";
import { Icon } from "@/components/Icons";
import { CategoryChip, TxRow } from "@/components/ui";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { useRepositoriesContext } from "@/components/RepositoriesContext";
import { DataError } from "@/components/DataError";

const PAGE = 100;

export default function TransactionsPage() {
  const { loading, error, transactions, accounts, months, month, setMonth } = useFinanceData();
  const { repos, readOnly } = useRepositoriesContext();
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
      // estorno (valor positivo em categoria de despesa) reduz a saída em vez de contar como entrada
      if (t.amount > 0 && getSubcategoria(t.categoryId).tipo !== "despesa") inflow += t.amount;
      else outflow += t.amount;
    }
    return { inflow, outflow };
  }, [filtered]);

  // agrupa por dia (lista já vem ordenada por data desc)
  const days = useMemo(() => {
    const out: { date: string; items: typeof filtered; net: number }[] = [];
    for (const t of filtered.slice(0, limit)) {
      let g = out[out.length - 1];
      if (!g || g.date !== t.date) out.push((g = { date: t.date, items: [], net: 0 }));
      g.items.push(t);
      if (!isNeutral(t.categoryId)) g.net += t.amount;
    }
    return out;
  }, [filtered, limit]);

  if (loading) return <p className="muted">Carregando…</p>;
  if (error) return <DataError message={error} />;

  return (
    <div>
      <div className="head">
        <div>
          <div className="eyebrow">Transações</div>
          <h1>Seus lançamentos</h1>
          <p className="muted">
            <span className="num">{filtered.length}</span> · entradas <span className="pos num">{formatBRL(totals.inflow)}</span> ·
            saídas <span className="num">{formatBRL(-totals.outflow)}</span>
          </p>
        </div>
        <div className="head-actions">
          {!allMonths && <MonthPicker months={months} value={month} onChange={setMonth} />}
          {!readOnly && <Link href="/lancar" className="btn btn-p btn-sm"><Icon name="plus" />Lançar</Link>}
        </div>
      </div>

      <input className="input busca" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: ifood, netflix…" aria-label="Buscar" />
      <details className="filtros">
        <summary>Filtros{accountId || categoryId || kind || allMonths ? " · ativos" : ""}</summary>
      <div className="card form-grid" style={{ marginBottom: 16 }}>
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
      </details>

      <div className="card">
        {filtered.length === 0 ? (
          <p className="muted empty">Nenhum lançamento encontrado com esses filtros.</p>
        ) : (
          days.map((g) => (
            <Fragment key={g.date}>
              <div className="tx-day">
                <span>{formatDayHeader(g.date)}{allMonths ? ` de ${g.date.slice(0, 4)}` : ""}</span>
                <span className="num">{formatSignedBRL(g.net)}</span>
              </div>
              {g.items.map((t) => {
                const sub = getSubcategoria(t.categoryId);
                return (
                  <Fragment key={t.id}>
                    <TxRow
                      categoryId={t.categoryId}
                      title={t.merchant}
                      meta={
                        <>
                          <CategoryChip categoryId={t.categoryId} onClick={readOnly ? undefined : () => setEditing(t.id)} title={`${sub.categoriaNome} › ${sub.nome}`} />
                          <span>{accName.get(t.accountId) ?? "—"}</span>
                          {t.recurring && (
                            <span title="Recorrente" style={{ display: "inline-flex" }}>
                              <Icon name="repeat" size={12} />
                              <span className="sr-only">Recorrente</span>
                            </span>
                          )}
                          <span className="mono" title={t.description}>{t.description}</span>
                          {!readOnly && editing !== t.id && (
                            <button type="button" className="icon-btn-sm" onClick={() => setEditing(t.id)} aria-label={`Editar ${t.description}`}>
                              <Icon name="edit" size={14} />
                            </button>
                          )}
                        </>
                      }
                      value={formatSignedBRL(t.amount)}
                      valueClass={isNeutral(t.categoryId) ? "neutral" : t.amount > 0 ? "pos" : ""}
                      onClick={readOnly ? undefined : () => setEditing(editing === t.id ? null : t.id)}
                    />
                    {editing === t.id && !readOnly && (
                      <TxEditor
                        tx={t}
                        accounts={accounts}
                        seriesCount={seriesSize(transactions, t)}
                        repos={repos}
                        onDone={(changed) => {
                          setEditing(null);
                          if (changed) notifyDataChanged();
                        }}
                      />
                    )}
                  </Fragment>
                );
              })}
            </Fragment>
          ))
        )}
        {filtered.length > limit && (
          <div className="row-wrap" style={{ justifyContent: "center", marginTop: 12 }}>
            <button type="button" className="btn btn-s" onClick={() => setLimit((l) => l + PAGE)}>
              Mostrar mais ({filtered.length - limit} restantes)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
