"use client";

import { useEffect, useMemo, useState } from "react";
import type { Account } from "@/lib/domain/types";
import type { Repositories } from "@/lib/repositories";
import { ensureAccount } from "@/lib/services/finance";
import { formatDateShort, formatMonth } from "@/lib/format/brl";
import { cardDays, invoiceFor, isCard } from "@/lib/metrics/fatura";
import { Icon } from "./Icons";

const NOVO = "__novo__";

const dia = (v: string) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
};

/**
 * Forma de pagamento (Pix/débito x crédito) e cartão, usada em Lançar e na edição.
 * Os dias de fechamento e vencimento do cartão ficam sempre visíveis e são salvos junto.
 */
export function usePagamento(accounts: Account[], initialAccountId?: string) {
  const contas = useMemo(() => accounts.filter((a) => !isCard(a)), [accounts]);
  const cartoes = useMemo(() => accounts.filter(isCard), [accounts]);
  const inicial = accounts.find((a) => a.id === initialAccountId);
  const [pagamento, setPagamento] = useState<"debito" | "credito">(isCard(inicial) ? "credito" : "debito");
  const [contaId, setContaId] = useState(inicial && !isCard(inicial) ? inicial.id : "");
  const [cartaoId, setCartaoIdState] = useState(inicial && isCard(inicial) ? inicial.id : "");
  const [nome, setNome] = useState("");
  const [fecha, setFecha] = useState("");
  const [vence, setVence] = useState("");

  const preencherDias = (c?: Account) => {
    if (!c) {
      setFecha("");
      setVence("");
      return;
    }
    const d = cardDays(c);
    setFecha(String(d.fechamento));
    setVence(String(d.vencimento));
  };

  const setCartaoId = (id: string) => {
    setCartaoIdState(id);
    preencherDias(cartoes.find((c) => c.id === id));
  };

  useEffect(() => {
    if ((!contaId || !contas.some((a) => a.id === contaId)) && contas.length) setContaId(contas[0].id);
  }, [contas, contaId]);

  useEffect(() => {
    if (cartaoId) return;
    const c = cartoes[0];
    setCartaoIdState(c?.id ?? NOVO);
    preencherDias(c);
  }, [cartoes, cartaoId]);

  const cartao = cartoes.find((c) => c.id === cartaoId);
  const dias = { diaFechamento: dia(fecha), diaVencimento: dia(vence) };

  /** Id da conta escolhida; cria o cartão novo ou grava os dias alterados. null = falta dado (veja o erro). */
  async function resolver(repos: Repositories, credito: boolean): Promise<{ id: string | null; erro?: string }> {
    if (!credito) {
      if (contaId) return { id: contaId };
      const acc = await ensureAccount({ id: "minha-conta", nome: "Minha conta", tipo: "corrente" }, repos);
      return { id: acc.id };
    }
    if (!dias.diaVencimento) return { id: null, erro: "Informe o dia do vencimento da fatura." };
    if (cartaoId === NOVO || !cartao) {
      if (!nome.trim()) return { id: null, erro: "Dê um nome para o cartão (ex.: Nubank)." };
      const acc = await ensureAccount({ nome: nome.trim(), tipo: "cartao", ...dias }, repos);
      setNome("");
      setCartaoIdState(acc.id);
      return { id: acc.id };
    }
    if (cartao.diaFechamento !== dias.diaFechamento || cartao.diaVencimento !== dias.diaVencimento) {
      await repos.accounts.upsert({ ...cartao, ...dias });
    }
    return { id: cartao.id };
  }

  return {
    pagamento, setPagamento, contas, cartoes, contaId, setContaId, cartaoId, setCartaoId,
    nome, setNome, fecha, setFecha, vence, setVence, dias, resolver,
  };
}

export type Pagamento = ReturnType<typeof usePagamento>;

export function PagamentoBotoes({ p }: { p: Pagamento }) {
  return (
    <div className="pay-grid" role="group" aria-label="Forma de pagamento">
      <button type="button" className="pay-opt" aria-pressed={p.pagamento === "debito"} onClick={() => p.setPagamento("debito")}>
        <Icon name="pix" /><span>Pix ou débito</span><small>sai agora</small>
      </button>
      <button type="button" className="pay-opt" aria-pressed={p.pagamento === "credito"} onClick={() => p.setPagamento("credito")}>
        <Icon name="card" /><span>Crédito</span><small>paga na fatura</small>
      </button>
    </div>
  );
}

/** Escolha do cartão + dias de fechamento/vencimento + em qual fatura cai. */
export function CartaoBox({ p, data }: { p: Pagamento; data: string }) {
  const fatura = /^\d{4}-\d{2}-\d{2}$/.test(data) && p.dias.diaVencimento ? invoiceFor(data, p.dias) : null;
  const so = (v: string) => v.replace(/\D/g, "").slice(0, 2);
  return (
    <div className="stack cartao-box">
      <div className="chips" style={{ marginBottom: 0 }} aria-label="Cartão">
        {p.cartoes.map((c) => (
          <button key={c.id} type="button" className="pill chip" aria-pressed={p.cartaoId === c.id} onClick={() => p.setCartaoId(c.id)}>
            <Icon name="card" />{c.nome}
          </button>
        ))}
        <button type="button" className="pill chip" aria-pressed={p.cartaoId === NOVO} onClick={() => p.setCartaoId(NOVO)}>
          <Icon name="plus" />Novo cartão
        </button>
      </div>
      {p.cartaoId === NOVO && (
        <label className="field">
          Nome do cartão
          <input value={p.nome} onChange={(e) => p.setNome(e.target.value)} placeholder="Nubank, Itaú…" />
        </label>
      )}
      <div className="form-grid dias-grid">
        <label className="field">
          Vence dia
          <input inputMode="numeric" placeholder="10" value={p.vence} onChange={(e) => p.setVence(so(e.target.value))} />
        </label>
        <label className="field">
          Fecha dia
          <input inputMode="numeric" placeholder={p.vence ? String(cardDays({ diaVencimento: Number(p.vence) }).fechamento) : "3"} value={p.fecha} onChange={(e) => p.setFecha(so(e.target.value))} />
        </label>
      </div>
      {fatura && (
        <div className="fatura-info">
          <span>Fatura de <strong>{formatMonth(fatura.month).split(" ")[0]}</strong> · vence {formatDateShort(fatura.due)}</span>
        </div>
      )}
    </div>
  );
}
