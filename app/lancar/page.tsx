"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Account, Transaction } from "@/lib/domain/types";
import { getSubcategoria } from "@/lib/categorization/taxonomy";
import { ensureAccount } from "@/lib/services/finance";
import { addManualEntry, deleteEntry, MAX_INSTALLMENTS, suggestCategory, todayISO, type ManualKind } from "@/lib/services/manual";
import { formatBRL, formatDateShort, formatMonth, formatSignedBRL } from "@/lib/format/brl";
import { cardDays, invoiceFor, isCard } from "@/lib/metrics/fatura";
import { parseMoneyInput } from "@/lib/goals";
import { CategorySelect } from "@/components/CategorySelect";
import { DataLocationNote } from "@/components/DataLocationNote";
import { Icon } from "@/components/Icons";
import { SampleDataButton } from "@/components/SampleDataButton";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { useRepositoriesContext } from "@/components/RepositoriesContext";

type Modo = "avista" | "parcelado" | "fixo";

export default function LancarPage() {
  const { loading, accounts, transactions, rules, settings } = useFinanceData();
  const { repos, readOnly } = useRepositoriesContext();
  const [kind, setKind] = useState<ManualKind>("saida");
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [categoria, setCategoria] = useState("");
  const [categoriaTocada, setCategoriaTocada] = useState(false);
  const [data, setData] = useState(todayISO());
  const [contaId, setContaId] = useState("");
  const [modo, setModo] = useState<Modo>("avista");
  const [parcelas, setParcelas] = useState(2);
  const [meses, setMeses] = useState(12);
  const [lembrar, setLembrar] = useState(true);
  const [pagamento, setPagamento] = useState<"debito" | "credito">("debito");
  const [cartaoId, setCartaoId] = useState("");
  const [novoCartao, setNovoCartao] = useState({ nome: "", fecha: "", vence: "" });
  const [editarDias, setEditarDias] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [feitos, setFeitos] = useState<Transaction[][]>([]);
  const valorRef = useRef<HTMLInputElement>(null);

  // primeira vez: cria a conta padrão para o cliente não precisar pensar nisso
  useEffect(() => {
    if (readOnly || loading || accounts.some((a) => !isCard(a))) return;
    void ensureAccount({ id: "minha-conta", nome: "Minha conta", tipo: "corrente" }, repos).then(() => notifyDataChanged());
  }, [accounts, loading, readOnly, repos]);

  const contas = useMemo(() => accounts.filter((a) => !isCard(a)), [accounts]);
  const cartoes = useMemo(() => accounts.filter(isCard), [accounts]);
  useEffect(() => {
    if ((!contaId || !contas.some((a) => a.id === contaId)) && contas.length) setContaId(contas[0].id);
    if (!loading && !cartaoId) setCartaoId(cartoes[0]?.id ?? "__novo__");
  }, [loading, contas, cartoes, contaId, cartaoId]);

  const credito = kind === "saida" && pagamento === "credito";
  const cartao = cartoes.find((a) => a.id === cartaoId);
  const diasCartao = cartaoId === "__novo__" || editarDias
    ? { diaFechamento: Number(novoCartao.fecha) || undefined, diaVencimento: Number(novoCartao.vence) || undefined }
    : cartao ?? {};
  const fatura = credito && /^\d{4}-\d{2}-\d{2}$/.test(data) ? invoiceFor(data, diasCartao) : null;
  const sugestao = useMemo(
    () => suggestCategory(descricao, kind, { userRules: rules, holderName: settings.holderName }),
    [descricao, kind, rules, settings.holderName],
  );
  const categoriaFinal = categoriaTocada && categoria ? categoria : sugestao.categoryId;
  const valorNum = parseMoneyInput(valor);

  // atalhos: descrições que o cliente já usou, mais recentes primeiro
  const recentes = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of [...transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      const d = t.description.replace(/\s\(\d+\/\d+\)$/, "");
      const key = d.toUpperCase();
      if ((kind === "saida") !== t.amount < 0 || seen.has(key)) continue;
      seen.add(key);
      out.push(d);
      if (out.length >= 6) break;
    }
    return out;
  }, [transactions, kind]);

  if (readOnly) {
    return (
      <div className="card empty stack">
        <h1>Somente leitura</h1>
        <p className="muted">No modo consultor você vê os lançamentos do cliente, mas não pode lançar por ele.</p>
      </div>
    );
  }

  const trocarTipo = (k: ManualKind) => {
    setKind(k);
    setCategoriaTocada(false);
    if (k === "entrada") setModo("avista");
  };

  const dia = (v: string) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
  };

  /** Conta usada no lançamento: cartão escolhido (criando ou ajustando os dias) ou conta corrente. */
  async function contaDoLancamento(): Promise<string | null> {
    if (!credito) return contaId || null;
    if (cartaoId === "__novo__") {
      if (!novoCartao.nome.trim()) {
        setErro("Dê um nome para o cartão (ex.: Nubank).");
        return null;
      }
      const acc = await ensureAccount(
        { nome: novoCartao.nome.trim(), tipo: "cartao", diaFechamento: dia(novoCartao.fecha), diaVencimento: dia(novoCartao.vence) },
        repos,
      );
      setNovoCartao({ nome: "", fecha: "", vence: "" });
      setCartaoId(acc.id);
      return acc.id;
    }
    if (cartao && editarDias) {
      const nova: Account = { ...cartao, diaFechamento: dia(novoCartao.fecha), diaVencimento: dia(novoCartao.vence) };
      await repos.accounts.upsert(nova);
      setEditarDias(false);
    }
    return cartao?.id ?? null;
  }

  function abrirDias() {
    const d = cardDays(cartao ?? {});
    setNovoCartao((c) => ({ ...c, fecha: String(d.fechamento), vence: String(d.vencimento) }));
    setEditarDias(true);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setBusy(true);
    try {
      const accId = await contaDoLancamento();
      if (!accId) {
        if (!credito) setErro("Escolha a conta.");
        return;
      }
      const txs = await addManualEntry(
        {
          kind,
          amount: valorNum,
          description: descricao,
          date: data,
          accountId: accId,
          categoryId: categoriaFinal,
          installments: modo === "parcelado" ? parcelas : 1,
          repeatMonths: modo === "fixo" ? meses : 1,
          rememberCategory: categoriaTocada && lembrar,
        },
        repos,
      );
      setFeitos((f) => [txs, ...f].slice(0, 8));
      setValor("");
      setDescricao("");
      setCategoria("");
      setCategoriaTocada(false);
      setModo("avista");
      notifyDataChanged();
      valorRef.current?.focus();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function desfazer(txs: Transaction[]) {
    await deleteEntry(txs[0].id, "all", repos);
    setFeitos((f) => f.filter((x) => x !== txs));
    notifyDataChanged();
  }

  const sub = getSubcategoria(categoriaFinal);

  return (
    <div className="narrow">
      <h1 className="mb">Novo lançamento</h1>

      <form className="card stack" onSubmit={salvar} noValidate>
        <div className="seg seg-full" role="group" aria-label="Tipo de lançamento">
          <button type="button" aria-pressed={kind === "saida"} onClick={() => trocarTipo("saida")}>Gasto</button>
          <button type="button" aria-pressed={kind === "entrada"} onClick={() => trocarTipo("entrada")}>Entrada</button>
        </div>

        <label className="field">
          {modo === "parcelado" ? "Valor total" : "Valor"}
          <input
            ref={valorRef}
            className="valor-grande num"
            inputMode="decimal"
            autoComplete="off"
            placeholder="R$ 0,00"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </label>

        <label className="field">
          Descrição
          <input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder={kind === "saida" ? "Mercado, iFood, Aluguel…" : "Salário, Freela, Pix…"}
            autoComplete="off"
            enterKeyHint="next"
          />
        </label>
        {recentes.length > 0 && !descricao && (
          <div className="chips" aria-label="Descrições recentes">
            {recentes.map((d) => (
              <button key={d} type="button" className="pill" onClick={() => setDescricao(d)}>{d}</button>
            ))}
          </div>
        )}

        {kind === "saida" && (
          <div className="pay-grid" role="group" aria-label="Forma de pagamento">
            <button type="button" className="pay-opt" aria-pressed={pagamento === "debito"} onClick={() => setPagamento("debito")}>
              <Icon name="pix" /><span>Pix ou débito</span><small>sai agora</small>
            </button>
            <button type="button" className="pay-opt" aria-pressed={pagamento === "credito"} onClick={() => setPagamento("credito")}>
              <Icon name="card" /><span>Crédito</span><small>paga na fatura</small>
            </button>
          </div>
        )}

        {credito && (
          <div className="stack cartao-box">
            <div className="chips" style={{ marginBottom: 0 }} aria-label="Cartão">
              {cartoes.map((c) => (
                <button key={c.id} type="button" className="pill chip" aria-pressed={cartaoId === c.id} onClick={() => { setCartaoId(c.id); setEditarDias(false); }}>
                  <Icon name="card" />{c.nome}
                </button>
              ))}
              <button type="button" className="pill chip" aria-pressed={cartaoId === "__novo__"} onClick={() => { setCartaoId("__novo__"); setEditarDias(false); }}>
                <Icon name="plus" />Novo cartão
              </button>
            </div>
            {cartaoId === "__novo__" && (
              <label className="field">
                Nome do cartão
                <input value={novoCartao.nome} onChange={(e) => setNovoCartao({ ...novoCartao, nome: e.target.value })} placeholder="Nubank, Itaú…" />
              </label>
            )}
            {(cartaoId === "__novo__" || editarDias) && (
              <div className="form-grid dias-grid">
                <label className="field">
                  Fecha dia
                  <input inputMode="numeric" placeholder="3" value={novoCartao.fecha} onChange={(e) => setNovoCartao({ ...novoCartao, fecha: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                </label>
                <label className="field">
                  Vence dia
                  <input inputMode="numeric" placeholder="10" value={novoCartao.vence} onChange={(e) => setNovoCartao({ ...novoCartao, vence: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                </label>
              </div>
            )}
            {fatura && (
              <div className="fatura-info">
                <span>Fatura de <strong>{formatMonth(fatura.month).split(" ")[0]}</strong> · vence {formatDateShort(fatura.due)}</span>
                {cartao && cartaoId !== "__novo__" && !editarDias && (
                  <button type="button" className="link-sm" onClick={abrirDias}>ajustar dias</button>
                )}
              </div>
            )}
          </div>
        )}

        {kind === "saida" && (
          <div className="seg seg-full" role="group" aria-label="Forma do gasto">
            <button type="button" aria-pressed={modo === "avista"} onClick={() => setModo("avista")}>À vista</button>
            <button type="button" aria-pressed={modo === "parcelado"} onClick={() => setModo("parcelado")}>Parcelado</button>
            <button type="button" aria-pressed={modo === "fixo"} onClick={() => setModo("fixo")}>Todo mês</button>
          </div>
        )}
        {kind === "saida" && modo === "parcelado" && (
          <label className="field">
            Parcelas
            <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
              {Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>{n}x{Number.isFinite(valorNum) && valorNum > 0 ? ` de ${formatBRL(valorNum / n)}` : ""}</option>
              ))}
            </select>
          </label>
        )}
        {kind === "saida" && modo === "fixo" && (
          <label className="field">
            Repetir por
            <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
              {[3, 6, 12, 24, 36].map((n) => (
                <option key={n} value={n}>{n} meses</option>
              ))}
            </select>
          </label>
        )}

        <div className="form-grid">
          <label className="field">
            Categoria{!categoriaTocada && descricao ? " · sugerida" : ""}
            <CategorySelect
              kind={kind}
              value={categoriaFinal}
              label="Categoria"
              onChange={(id) => {
                setCategoria(id);
                setCategoriaTocada(true);
              }}
            />
          </label>
          <label className="field">
            {credito ? "Data da compra" : "Data"}
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        {categoriaTocada && descricao.trim() && (
          <label className="check">
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
            Sempre usar {sub.nome} para “{descricao.trim()}”
          </label>
        )}

        {!credito && contas.length > 1 && (
          <div className="chips" style={{ marginBottom: 0 }} aria-label={kind === "saida" ? "Pago com" : "Recebido em"}>
            {contas.map((c) => (
              <button key={c.id} type="button" className="pill chip" aria-pressed={contaId === c.id} onClick={() => setContaId(c.id)}>
                <Icon name="wallet" />{c.nome}
              </button>
            ))}
          </div>
        )}

        {erro && (
          <div className="alert cr" role="alert">
            <Icon name="alert" />
            <p>{erro}</p>
          </div>
        )}

        <button type="submit" className="btn btn-p" disabled={busy}>
          <Icon name="plus" />
          {busy ? "Salvando…" : kind === "saida" ? (credito ? "Lançar no crédito" : "Lançar gasto") : "Lançar entrada"}
        </button>
      </form>

      {feitos.length > 0 && (
        <section className="card stack mt" aria-live="polite">
          <h2>Lançados agora</h2>
          {feitos.map((txs) => {
            const t = txs[0];
            return (
              <div key={t.id} className="row" style={{ alignItems: "center" }}>
                <div style={{ minWidth: 0 }}>
                  <div className="ellipsis"><strong>{t.description}</strong></div>
                  <div className="sub">
                    {getSubcategoria(t.categoryId).nome}
                    {txs.length > 1 ? ` · ${txs.length} meses` : ""}
                  </div>
                </div>
                <span className={`num ${t.amount > 0 ? "pos" : ""}`}>{formatSignedBRL(t.amount)}</span>
                <button type="button" className="btn btn-g btn-sm" onClick={() => desfazer(txs)}>Desfazer</button>
              </div>
            );
          })}
          <Link href="/transacoes" className="btn btn-s btn-sm" style={{ alignSelf: "flex-start" }}>Ver lançamentos</Link>
        </section>
      )}

      <Link href="/atalho" className="siri-link mt">
        <Icon name="mic" /> Lançar falando com a Siri
      </Link>

      {transactions.length === 0 && feitos.length === 0 && (
        <div className="card stack mt">
          <div><SampleDataButton className="btn btn-g" /></div>
          <DataLocationNote className="sub" />
        </div>
      )}
    </div>
  );
}
