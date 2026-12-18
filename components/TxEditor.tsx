"use client";

import { useState } from "react";
import type { Account, Transaction } from "@/lib/domain/types";
import type { Repositories } from "@/lib/repositories";
import { deleteEntry, editEntry, type SeriesScope } from "@/lib/services/manual";
import { parseMoneyInput } from "@/lib/goals";
import { CategorySelect } from "./CategorySelect";
import { Icon } from "./Icons";
import { CartaoBox, PagamentoBotoes, usePagamento } from "./Pagamento";

const fmt = (n: number) => Math.abs(n).toFixed(2).replace(".", ",");

/** Edição de um lançamento: valor, descrição, categoria, data, conta; excluir. */
export function TxEditor({
  tx,
  accounts,
  seriesCount,
  repos,
  onDone,
}: {
  tx: Transaction;
  accounts: Account[];
  seriesCount: number;
  repos: Repositories;
  onDone: (changed: boolean) => void;
}) {
  const kindOf = tx.amount < 0 ? "saida" : "entrada";
  const [kind, setKind] = useState<"saida" | "entrada">(kindOf);
  const [valor, setValor] = useState(fmt(tx.amount));
  const [descricao, setDescricao] = useState(tx.description.replace(/\s\(\d+\/\d+\)$/, ""));
  const [categoria, setCategoria] = useState(tx.categoryId);
  const [data, setData] = useState(tx.date);
  const pg = usePagamento(accounts, tx.accountId);
  const credito = kind === "saida" && pg.pagamento === "credito";
  const [scope, setScope] = useState<SeriesScope>("one");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  const salvar = async () => {
    setErro("");
    setBusy(true);
    try {
      const amount = parseMoneyInput(valor);
      const { id: conta, erro: e2 } = await pg.resolver(repos, credito);
      if (!conta) {
        setErro(e2 ?? "Escolha a conta.");
        return;
      }
      await editEntry(
        tx.id,
        {
          amount: Math.abs(amount - Math.abs(tx.amount)) > 0.001 ? amount : undefined,
          kind: kind !== kindOf ? kind : undefined,
          description: descricao.trim() !== tx.description.replace(/\s\(\d+\/\d+\)$/, "") ? descricao : undefined,
          categoryId: categoria !== tx.categoryId ? categoria : undefined,
          date: data !== tx.date ? data : undefined,
          accountId: conta !== tx.accountId ? conta : undefined,
        },
        scope,
        repos,
      );
      onDone(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  const excluir = async () => {
    setBusy(true);
    try {
      await deleteEntry(tx.id, scope, repos);
      onDone(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível excluir.");
      setBusy(false);
    }
  };

  return (
    <div className="card stack tx-editor" style={{ margin: "8px 0" }}>
      <div className="seg" role="group" aria-label="Tipo" style={{ alignSelf: "flex-start" }}>
        <button type="button" aria-pressed={kind === "saida"} onClick={() => setKind("saida")}>Gasto</button>
        <button type="button" aria-pressed={kind === "entrada"} onClick={() => setKind("entrada")}>Entrada</button>
      </div>
      <div className="form-grid">
        <label className="field">
          Valor (R$)
          <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <label className="field">
          Descrição
          <input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <label className="field">
          Categoria
          <CategorySelect kind={kind} value={categoria} onChange={setCategoria} />
        </label>
        <label className="field">
          Data
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        {seriesCount > 1 && (
          <label className="field">
            Aplicar em
            <select value={scope} onChange={(e) => setScope(e.target.value as SeriesScope)}>
              <option value="one">Só este</option>
              <option value="next">Este e os próximos</option>
              <option value="all">Todos os {seriesCount}</option>
            </select>
          </label>
        )}
      </div>
      {kind === "saida" && <PagamentoBotoes p={pg} />}
      {credito && <CartaoBox p={pg} data={data} />}
      {!credito && pg.contas.length > 1 && (
        <label className="field">
          Conta
          <select value={pg.contaId} onChange={(e) => pg.setContaId(e.target.value)}>
            {pg.contas.map((a) => (
              <option key={a.id} value={a.id}>{a.nome}</option>
            ))}
          </select>
        </label>
      )}
      {erro && <p className="neg small" role="alert">{erro}</p>}
      {confirmDelete ? (
        <div className="row-wrap">
          <span className="small">
            Excluir {scope === "one" ? "este lançamento" : scope === "next" ? "este e os próximos" : `os ${seriesCount} lançamentos`}?
          </span>
          <button type="button" className="btn btn-s btn-danger btn-sm" onClick={excluir} disabled={busy}><Icon name="trash" />Excluir</button>
          <button type="button" className="btn btn-g btn-sm" onClick={() => setConfirmDelete(false)}>Voltar</button>
        </div>
      ) : (
        <div className="row-wrap">
          <button type="button" className="btn btn-p btn-sm" onClick={salvar} disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>
          <button type="button" className="btn btn-g btn-sm" onClick={() => onDone(false)}>Cancelar</button>
          <button type="button" className="btn btn-g btn-sm btn-danger" onClick={() => setConfirmDelete(true)} style={{ marginLeft: "auto" }}><Icon name="trash" />Excluir</button>
        </div>
      )}
    </div>
  );
}
